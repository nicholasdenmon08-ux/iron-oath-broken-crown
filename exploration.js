import {mayExplore} from './army-movement.js';
import {missionOf} from './engine.js';
import {rememberMeeting,renderConversation,socialTrust} from './social-memory.js';
import {boutView} from './personal-combat.js';
import {hostileStop,hostileView,hostileAction,hostileRoadsTick,roadBarred} from './road-hostile.js';
import {company,departTogether,arriveTogether,syncParty,syncParties,partyView} from './travel-party.js';
import {escortDepart,escortArrive} from './escort.js';
import {initializeGeography} from './geography.js';
import {transferGold,canSpendTurn,spendTurn} from './integration.js';
import {draw} from './variation.js';
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName,humanize,figureHint} from './npc-identity.js';
import {planRoute,storedRoute,nodeFor,transport,routeLegs} from './travel-network.js';
import {conversationAccess} from './conversation-access.js';
import {residenceOf} from './settlement-view.js';
import {characterAbsent,controllingAccount} from './absence.js';
import {trade as marketTrade} from './world.js';
import {marketQuote} from './market-price.js';
import {relationshipAction} from './relationships.js';
import {isTavernOpen,hourOf} from './npc-schedule.js';

const innAdjectives=['Silver','Golden','Black','White','Red','Green','Grey','Copper','Iron','Ivory','Amber','Blue','Old','Royal','Wandering','Sleeping','Laughing','Dancing','Broken','Crooked','Quiet','Bold','Rusty','Lucky','Gentle','Wild','Humble','Gilded','Painted','Hollow','Hidden','Faithful'];
const innSubjects=['Stag','Fox','Lion','Crown','Lantern','Harp','Oak','Raven','Hound','Swan','Pilgrim','Knight','Plough','Anchor','Falcon','Boar','Bear','Hare','Wolf','Ram','Bell','Shield','Spear','Rose','Thistle','Wren','Horse','Goose','Heron','Pike','Grail','Horseshoe','Sickle','Badger','Miller','Shepherd','Sailor','Archer','Abbott','Dragon','Wheel','Chalice','Cockerel','Owl','Hawk','Fisher','Merchant','Smith','Trout','Salmon','Apple','Pear','Acorn','Willow','Tower','Gate','Bridge','Barrel','Kettle','Anvil','Quill','Candle','Moon','Sun'];
function venueName(p,type,used){if(type==='library')return p.name+' Library';let h=2166136261;for(const c of p.id)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;for(let i=0;i<2048;i++){const n=(h+i)%2048;const regional={yamamah:['Date Palm','Desert Rose','Falcon','Caravan','Oasis','Crescent','Jasmine','Acacia','Water Jar','Gazelle','Dune','Frankincense','Saffron','Sand Grouse','Fig Tree','Mountain Spring'],northreach:['Elk','Snow Hare','Pine','Mountain Goat','Wolf','Fir','Icefall','Raven','Frost','Bear','Peak','Hearth','Antler','Owl','Spruce','Ram'],valewood:['Oak','Fern','Hind','Hazel','Wren','Acorn','Fox','Willow','Ash','Thorn','Badger','Woodpecker','Ivy','Brook','Rowan','Beech'],dunmere:['Heron','Reed','Pike','Eel','Otter','Marsh','Rush','Swan','Kingfisher','Moor','Crane','Frog','Sedge','Watermill','Duck','Fen'],westmark:['Anchor','Gull','Sail','Harbor','Lighthouse','Dolphin','Tern','Herring','Cod','Compass','Ship','Oar','Cliff','Tide','Shell','Seahorse'],ashford:['Stag','Plough','Crown','Horseshoe','Wheat','Anvil','Miller','Shepherd','Harp','Knight','Bell','Rose','Hound','Barrel','Apple','Shield']};const pool=regional[String(p.region).toLowerCase()]??innSubjects;const name='The '+innAdjectives[n%32]+' '+pool[Math.floor(n/32)%pool.length]+(n>=32*pool.length?' of '+p.name:'');if(!used.has(name)){used.add(name);return name;}}return 'The '+p.name+' Lantern';}
export function explorationMap(w,id){
 const a=w.actors[id];if(!a?.alive)throw Error('Living traveler required');
 const g=initializeGeography(w);const used=new Set(Object.values(g.places).map(p=>p.name));
 for(const p of Object.values(g.places).filter(p=>p.type==='city'||p.type==='village')){
  for(const type of (p.type==='city'?['tavern','library']:['tavern'])){
   const key=p.id+'-'+type;
   if(type==='tavern'&&g.places[key]&&(/ Inn$/.test(g.places[key].name)||/\\d/.test(g.places[key].name))){g.places[key].name=venueName(p,type,used);}
   g.places[key]??={id:key,name:venueName(p,type,used),type,parent:p.id,region:p.region,x:p.x,y:p.y,terrain:p.terrain,owner:null};
  }
 }
 w.exploration??={journeys:{},locations:{},encounters:{}};
 const e=w.exploration;
 const location=g.places[e.locations[id]]?.region===a.regionId?e.locations[id]:a.regionId;
 const here=g.places[location];const contacts=here?.type==='tavern'?Object.values(w.actors).filter(b=>b.id!==id&&b.alive&&b.age>=18&&a.age>=18&&b.regionId===a.regionId&&e.locations[b.id]===location&&!e.journeys[b.id]&&!w.travel?.[b.id]&&!w.warLedger?.captives?.[b.id]).map(b=>({id:b.id,name:displayName(w,b),requiresConsent:b.kind==='player'||!!b.accountId||b.id==='rowan'})):[];
 return {location,town:localTown(w,location),venue:here?.type??null,contacts,journey:e.journeys[id]??null,encounter:e.encounters[id]?.road?roadEncounterView(w,id):e.encounters[id]?{...e.encounters[id],name:humanize(w,e.encounters[id].name),figure:figureHint(w.actors[e.encounters[id].contact])}:null,bout:boutView(w,id),party:partyView(w,id),places:Object.values(g.places).filter(p=>p.region===a.regionId&&['village','city','tavern','library','fortress','religious','fiefdom'].includes(p.type)),neighborPlaces:Object.values(g.places).filter(p=>(w.regions[a.regionId].neighbors??[]).includes(p.region)&&['city','village'].includes(p.type)).map(p=>({id:p.id,name:p.name,region:w.regions[p.region].name})),neighbors:w.regions[a.regionId].neighbors??[]};
}
// Why a journey cannot start, or null. Shared by the journey itself and the route preview so the player is
// told exactly what blocks them (a pending road encounter no longer does: setting out again moves on from it).
// How soldiers travel with their commander (lane #96). 'accompany': they march with you (an encampment, if any,
// is broken; rations are charged like a march); 'stay': an existing camp keeps them while you explore its kingdom;
// 'garrison': you chose to leave them at the place you stand. Otherwise `why` says exactly what blocks and how to fix it.
export function armyTravel(w,id,p,{garrison}={}){
 const a=w.actors[id],c=w.encampments?.[id];
 if(!(a?.soldiers>0))return {mode:'none'};
 const here=explorationMap(w,id).location,sameTown=!c||localTown(w,here)===localTown(w,c.place);
 if(garrison&&!c){return p.region===a.regionId?{mode:'garrison'}:{why:'Garrisoned soldiers stay in this kingdom: choose "March with your army", or give command to a sworn officer to travel alone'};}
 if(c&&mayExplore(w,id,p))return {mode:'stay'};
 if(c&&c.delegate)return {why:'Your army is commanded by an officer at the camp: take command back (Rejoin army) to march it, or travel within '+(w.regions[c.region]?.name??'its kingdom')};
 if(c&&!sameTown)return {why:'Your army is camped at '+(w.geography?.places?.[c.place]?.name??'its camp')+': rejoin it to march together, or travel within '+(w.regions[c.region]?.name??'its kingdom')+' while it holds camp'};
 return {mode:'accompany'};
}
// Provisions for soldiers who travel with you: the same ration as a march (one per three soldiers a day).
export const armyRations=(soldiers,days)=>Math.ceil(Math.max(0,soldiers)*Math.max(1,days)/3);
export function travelBlock(w,id,destination,{garrison}={}){
 const a=w.actors[id];if(!a?.alive)return 'Living traveler required';
 const view=explorationMap(w,id),p=w.geography.places[destination],r=w.regions[a.regionId];
 if(!p)return 'Unknown destination';
 if(destination===view.location)return 'You are already here';
 if(view.journey)return 'You are already on the road';
 if(w.travel?.[id])return 'Your army is marching: halt the march to travel on your own';
 if(w.warLedger?.captives?.[id])return 'You are held captive';
 if(missionOf(w,id))return 'You are on an assigned mission';
 if(a.soldiers>0){ // lane #96: a levy never immobilises its commander. By default the soldiers go with you.
  const mode=armyTravel(w,id,p,{garrison});
  if(mode.why)return mode.why;
 }
 if(p.region!==a.regionId&&!(r.neighbors??[]).includes(p.region))return 'Destination is not adjacent';
 return null;
}
// Places inside one settlement (the town and its taverns, libraries and other buildings) are a short walk
// apart: moving between them takes no world time, no food and no turn. Owner-approved rule (2026-12-20).
export function localMove(w,id,destination){
 const a=w.actors[id];if(!a?.alive)return null;
 const view=explorationMap(w,id),g=w.geography.places,here=g[view.location],p=g[destination];
 if(!here||!p||p.region!==a.regionId||here.id===p.id)return null;
 const town=x=>localTown(w,x.id);
 return town(here)===town(p)?{from:here.id,to:p.id,town:town(p)}:null;
}
// The settlement a place belongs to: a building's town, the town itself, or for a character recorded only at
// kingdom level, the settlement the road network starts from there.
export function localTown(w,placeId){
 const g=w.geography?.places??{},x=g[placeId];if(!x)return null;
 if(x.type==='kingdom')return nodeFor(w,x.id);
 const towns=['city','village','fortress','fiefdom','religious'];
 return x.parent&&towns.includes(g[x.parent]?.type)&&!towns.includes(x.type)&&!['kingdom','province','county'].includes(x.type)?x.parent:x.id;
}
export function localBlock(w,id){
 const e=w.exploration;
 if(e?.journeys?.[id])return 'You are on the road: turn back or arrive first';
 if(w.travel?.[id])return 'Your army is marching: halt the march to walk the streets';
 if(w.warLedger?.captives?.[id])return 'You are held captive';
 return null;
}
export function walkLocal(w,id,destination){
 const step=localMove(w,id,destination);if(!step)return null;
 const why=localBlock(w,id);if(why)throw Error(why);
 const a=w.actors[id],e=w.exploration;
 if(a.soldiers>0&&!w.encampments?.[id]){(w.encampments??={})[id]={region:a.regionId,place:step.from,since:w.day,soldiers:a.soldiers};(w.armyMovements??=[]).push({day:w.day,actor:id,event:'encamped',at:step.from,soldiers:a.soldiers,reason:'commander entered the settlement'});}
 if(e.encounters?.[id])resolveEncounter(w,id,'continue');
 e.locations[id]=destination;
 return {local:true,from:step.from,to:destination,days:0};
}
// Mounts (lane #23, pacing canon): a living horse or camel of your own lets you ride, half again as fast as on
// foot (PACE.mounted). Pack animals (donkey, mule) carry baggage, not riders. Elite mounts belong to #17.
export const RIDING=new Set(['horse','camel']);
export function mountOf(w,id){return Object.values(w.companions?.pets??{}).filter(p=>p.owner===id&&p.alive&&RIDING.has(p.species)).sort((x,y)=>x.id<y.id?-1:1)[0]??null;}
export function travelMode(w,id,mode){if(mode==='foot')return 'foot';if(mode==='mounted')return mountOf(w,id)?'mounted':null;return mountOf(w,id)?'mounted':'foot';}
export function travelPlan(w,id,destination,{mode,garrison}={}){
 const why=travelBlock(w,id,destination,{garrison});if(why)return {ok:false,why};
 const a=w.actors[id],army=armyTravel(w,id,w.geography.places[destination],{garrison}).mode==='accompany';
 if(army&&mode==='mounted')return {ok:false,why:'Your soldiers march on foot: you cannot ride ahead without them'};
 const party=company(w,id),n=party.going.length;
 if(mode==='mounted'&&party.unmounted.length)return {ok:false,why:party.unmounted.join(', ')+(party.unmounted.length>1?' have':' has')+' no horse or camel: travel on foot together, or ask them to stay behind'};
 const m=travelMode(w,id,army||party.unmounted.length?'foot':mode);if(!m)return {ok:false,why:'You have no horse or camel to ride'};
 const route=planRoute(w,explorationMap(w,id).location,destination,{mode:m});
 if(!route)return {ok:false,why:'No road or crossing reaches that place'};
 const rations=army?armyRations(a.soldiers,route.days):0,shared=route.food*n,need=route.food+rations+shared; // each companion eats what one traveller eats, from their lord's stores
 const lacks=a.food<need?'Insufficient provisions: '+need+' food needed'+(rations||shared?' ('+[route.food+' for you',...(shared?[shared+' for your '+n+(n>1?' companions':' companion')]:[]),...(rations?[rations+' for your '+a.soldiers+' soldiers']:[])].join(', ')+')':''):a.gold<route.toll?'Ferry toll of '+route.toll+' gold needed':null;
 return {ok:!lacks,why:lacks,route:rations||shared?{...route,food:need,personalFood:route.food,...(rations?{armyFood:rations}:{}),...(shared?{companionFood:shared}:{})}:route,army:army?{soldiers:a.soldiers,rations}:null,company:{...party,food:shared}};
}
export function personalTravel(w,id,destination,{mode,garrison}={}){
 const local=walkLocal(w,id,destination);if(local)return local;
 const plan=travelPlan(w,id,destination,{mode,garrison});
 if(!plan.ok)throw Error(plan.route?plan.why:'Travel unavailable: '+plan.why);
 const a=w.actors[id],e=w.exploration,route=plan.route,here=explorationMap(w,id).location;
 if(plan.army&&w.encampments?.[id]){delete w.encampments[id];(w.armyMovements??=[]).push({day:w.day,actor:id,event:'camp broken',at:here,reason:'army accompanies its commander'});}
 else if(garrison&&a.soldiers>0&&!w.encampments?.[id]){(w.encampments??={})[id]={region:a.regionId,place:here,since:w.day,soldiers:a.soldiers};(w.armyMovements??=[]).push({day:w.day,actor:id,event:'encamped',at:here,soldiers:a.soldiers,reason:'garrisoned before the commander set out'});}
 if(plan.army)(w.armyMovements??=[]).push({day:w.day,actor:id,event:'army accompanies',from:here,to:destination,soldiers:a.soldiers});
 if(e.encounters[id])resolveEncounter(w,id,'continue');
 a.food-=route.food;if(route.toll)transferGold(w,'actor:'+id,'region:'+a.regionId,route.toll,'ferry toll');
 e.journeys[id]={destination,origin:a.regionId,due:w.day+route.days,departed:w.day,food:route.food,route:storedRoute(route)};
 e.journeys[id].from=e.locations[id]??null; // the place left (journeyOrigin)
 departTogether(w,id,plan.company.going.map(x=>x.id));escortDepart(w,id);
 return e.journeys[id];
}
// Turning back (lane #23). Before the first day on the road has passed the party has not left: the journey is
// cancelled where it stands and the provisions come back. Once days have passed the party walks back the way
// it came: a return journey to the place it set out from, as long as it has been out, drawn on the reversed
// road from where the party now stands (no snap back to the start). Provisions already carried cover the
// return; any surplus comes back, a shortfall is taken from stores (or the party must press on).
// The canonical place a journey set out from: where the traveller stood (the place they chose to leave), which
// may be a site or district rather than the road node the route starts at (route.via[0]). The journey view's
// `from` and the turn-back offer both read this, so they always name the same place.
export function journeyOrigin(w,id,j=w.exploration?.journeys?.[id]){
 if(!j)return null;
 return j.from??w.exploration?.locations?.[id]??j.route?.via?.[0]??j.route?.from??null;
}
export function turnBackPlan(w,id){
 const a=w.actors[id],e=w.exploration,j=e?.journeys?.[id];
 if(!a?.alive||!j)return null;
 const departed=j.departed??j.due-1,total=Math.max(1,j.due-departed),elapsed=Math.max(0,Math.min(total,w.day-departed)),spent=j.food??0;
 const home=journeyOrigin(w,id,j)??a.regionId;
 if(j.returning)return {kind:'none',days:Math.max(0,j.due-w.day),to:j.destination,refund:0,shortfall:0};
 if(!elapsed)return {kind:'stay',days:0,to:home,refund:Math.floor(spent*Math.min(1,Math.max(0,j.due-w.day)/total)),shortfall:0};
 const net=spent*(total-2*elapsed)/total;
 return {kind:'return',days:elapsed,to:home,refund:net>0?Math.floor(net):0,shortfall:net<0?Math.ceil(-net):0};
}
// Take a shorter road (lane #23): a journey planned on the old road network (or before the weather cleared)
// keeps the road already walked and goes on to the next place on it (no jump back or ahead); from there the
// rest is re-planned on the current network. The arrival day moves, and provisions for days no longer needed
// come back (extra days take extra food). Returns null when the stored road is already the best.
export function reroutePlan(w,id){
 const a=w.actors[id],e=w.exploration,j=e?.journeys?.[id],r=j?.route;
 if(!a?.alive||!j||j.returning||!r?.edges?.length||!Array.isArray(r.via)||r.via.length!==r.edges.length+1)return null;
 const lens=routeLegs(w,r).map(l=>l.length),sum=lens.reduce((x,y)=>x+y,0)||1;
 const departed=j.departed??j.due-1,total=Math.max(1,j.due-departed),elapsed=Math.max(0,Math.min(total,w.day-departed)),walked=elapsed/total*sum;
 let k=0,run=0;while(k<lens.length&&run+1e-6<walked){run+=lens[k];k++;} // via[k]: the first place not yet passed
 const here=r.via[k],rest=planRoute(w,here,j.destination,{mode:r.mode??'foot'});if(!rest)return null;
 const toNext=(run-walked)/sum*total,days=Math.max(1,Math.ceil(toNext+rest.days-1e-9));
 if(days>=j.due-w.day)return null;
 const length=run+rest.length,f=Math.min(.95,walked/length),span=Math.max(days,Math.round(days/(1-f)));
 const perDay=(j.food??0)/total,food=Math.ceil(perDay*(elapsed+days)-1e-9)-(j.food??0);
 return {from:here,days,due:w.day+days,departed:w.day+days-span,saves:j.due-(w.day+days),food,
  route:{...storedRoute(rest),from:r.from,days:span,edges:[...r.edges.slice(0,k),...rest.edges],via:[...r.via.slice(0,k),...rest.via],length:Math.round(length*10)/10}};
}
// Stop at the next place on the road (lane #23): the journey ends at the first settlement the party has not
// yet passed, reached at the pace it has been keeping (no jump). Provisions for the days no longer needed come
// back. Before the first day on the road this is the same as staying put (see turnBackPlan).
export function stopPlan(w,id){
 const a=w.actors[id],j=w.exploration?.journeys?.[id],r=j?.route;
 if(!a?.alive||!j||!r?.edges?.length||!Array.isArray(r.via)||r.via.length!==r.edges.length+1)return null;
 const lens=routeLegs(w,r).map(l=>l.length),sum=lens.reduce((x,y)=>x+y,0)||1;
 const departed=j.departed??j.due-1,total=Math.max(1,j.due-departed),elapsed=Math.max(0,Math.min(total,w.day-departed)),walked=elapsed/total*sum;
 if(!elapsed)return null;
 let k=0,run=0;while(k<lens.length&&run+1e-6<walked){run+=lens[k];k++;}
 if(k>=lens.length)return null; // the next place is the destination itself
 const days=Math.max(1,Math.ceil((run-walked)/sum*total-1e-9)),f=Math.min(.95,walked/(run||1)),span=Math.max(days,Math.round(days/(1-f)));
 const perDay=(j.food??0)/total,refund=Math.max(0,Math.floor((j.food??0)-perDay*(elapsed+days)));
 return {at:r.via[k],days,due:w.day+days,departed:w.day+days-span,refund,route:{...r,to:r.via[k],edges:r.edges.slice(0,k),via:r.via.slice(0,k+1),days:span,length:Math.round(run*10)/10}};
}
export function stopJourney(w,id){
 const barred=roadBarred(w,id);if(barred)throw Error(barred);
 const plan=stopPlan(w,id);if(!plan)throw Error('No settlement to stop at before your destination');
 const a=w.actors[id],j=w.exploration.journeys[id];
 a.food=(a.food??0)+plan.refund;
 Object.assign(j,{setOut:j.setOut??j.departed,destination:plan.at,departed:plan.departed,due:plan.due,food:Math.max(0,(j.food??0)-plan.refund),route:plan.route,stopped:w.day});syncParty(w,id);
 return {at:plan.at,due:plan.due,refund:plan.refund};
}
export function rerouteJourney(w,id){
 const barred=roadBarred(w,id);if(barred)throw Error(barred);
 const plan=reroutePlan(w,id);if(!plan)throw Error('No shorter road from here');
 const a=w.actors[id],j=w.exploration.journeys[id];
 if(plan.food>0&&(a.food??0)<plan.food)throw Error('Insufficient provisions: '+plan.food+' more food needed');
 a.food=(a.food??0)-plan.food;
 Object.assign(j,{setOut:j.setOut??j.departed,departed:plan.departed,due:plan.due,food:Math.max(0,(j.food??0)+plan.food),route:plan.route,rerouted:w.day});syncParty(w,id);
 return {due:plan.due,saves:plan.saves,food:-plan.food,from:plan.from};
}
export function cancelJourney(w,id){
 const barred=roadBarred(w,id);if(barred)throw Error(barred);
 const a=w.actors[id],e=w.exploration,j=e?.journeys?.[id];
 if(!a?.alive||!j)throw Error('No journey to cancel');
 const plan=turnBackPlan(w,id);
 if(plan.kind==='none')throw Error('You are already on your way back');
 if(plan.kind==='return'){
  if((a.food??0)<plan.shortfall)throw Error('Insufficient provisions to turn back: '+plan.shortfall+' more food needed; press on instead');
  a.food=(a.food??0)+plan.refund-plan.shortfall;
  const total=Math.max(1,j.due-(j.departed??j.due-1)),r=j.route,back=r?.edges?.length?{...r,from:r.to,to:r.from,edges:[...r.edges].reverse(),via:[...(r.via??[])].reverse(),days:total}:null;
  // progress on the reversed road starts where the party stands: (total - elapsed) of total days already behind it
  e.journeys[id]={destination:plan.to,origin:j.origin,setOut:w.day,departed:w.day-(total-plan.days),due:w.day+plan.days,food:0,returning:true,turnedBackFrom:j.destination,turnedBackDay:w.day,...(back?{route:back}:{})};syncParty(w,id);
  return {at:plan.to,returning:true,due:w.day+plan.days,refund:plan.refund,shortfall:plan.shortfall};
 }
 a.food=(a.food??0)+plan.refund;
 delete e.journeys[id];syncParty(w,id);
 return {at:plan.to,refund:plan.refund};
}
export function explorationTick(w,secret){
 if(roadConfig.enabled)roadEncounterTick(w,secret);else arrivalTick(w,secret);
 syncParties(w);
}
// The day's arrivals and the arrival encounter: the tick as it was before lane #12, unchanged.
function arrivalTick(w,secret){
 const e=w.exploration;if(!e)return;
 for(const [id,j] of Object.entries(e.journeys)){
  if(j.with)continue; // companions arrive with their lord
  const a=w.actors[id];if(!a?.alive||a.regionId!==j.origin||w.warLedger?.captives?.[id]){delete e.journeys[id];continue;}
  if(j.due>w.day)continue;
  const p=w.geography.places[j.destination];delete e.journeys[id];if(!p)continue;
  a.regionId=p.region;e.locations[id]=p.id;const came=new Set(arriveTogether(w,id,j,p));escortArrive(w,id,p,came);if(j.detached)continue; // sent by their lord (retinue.js)
  const options=['traveling merchant','wandering scholar','roadside pilgrim','local storyteller'];
  const roll=draw(secret,id,w.day,'road-encounter');
  const hidden=hiddenHeirs(w,id);const locals=Object.values(w.actors).filter(x=>x.id!==id&&!came.has(x.id)&&x.alive&&x.kind==='npc'&&!x.accountId&&x.age>=18&&!isMinor(w,x)&&!hidden.has(x.id)&&x.regionId===p.region&&!w.travel?.[x.id]&&!e.journeys[x.id]&&!w.warLedger?.captives?.[x.id]).sort((a,b)=>a.id.localeCompare(b.id));
  if(roll<.65&&locals.length){const contact=locals[Math.floor(draw(secret,id,w.day,'road-contact')*locals.length)%locals.length];e.encounters[id]={day:w.day,place:p.id,contact:contact.id,name:contact.name,kind:options[Math.floor(roll/.65*options.length)]};}
 }
}
export function resolveEncounter(w,id,choice){
 const a=w.actors[id],e=w.exploration,event=e?.encounters[id];
 if(!a?.alive||!event||!['listen','continue'].includes(choice))throw Error('No available encounter');
 const out={choice,contact:event.contact,name:humanize(w,event.name),kind:event.kind,place:event.place,placeName:w.geography?.places?.[event.place]?.name??null,dialogue:[]};
 if(choice==='listen'){const b=w.actors[event.contact];if(b?.alive&&b.regionId===a.regionId){rememberMeeting(w,id,b.id,'road encounter');
   // what they actually say: the same conversation voice as the streets and taverns, opened by their errand on the road
   const opener={'traveling merchant':'Prices are up on the roads. Buy where the harvest was good, sell where it failed.','wandering scholar':'I go from library to library. Every town keeps a different memory of the old crown.','roadside pilgrim':'I walk to the shrines. Pray with me a moment, if you have the time.','local storyteller':'Sit a moment and I will tell you how this place got its name.'}[event.kind];
   const region=w.regions?.[a.regionId],place=w.geography?.places?.[event.place];
   const shown=displayName(w,b),lines=renderConversation({name:shown,day:w.day,news:[]},{first:!a.conversations?.some(c=>c.other===b.id),trust:socialTrust(b,id),professions:Object.entries(b.professions??{}).filter(([,v])=>v?.active).map(([k])=>k),personality:b.personality??{},where:place?.type??'town',placeName:place?.name,weather:region?.weather?.condition??null,day:w.day,hostRank:a.rank??0,speakerRank:b.rank??0});out.dialogue=[lines[0],...(opener?[shown+': '+opener]:[]),...lines.slice(1)];
   out.present=true;out.age=b.age;}
  else out.dialogue=[out.name+' has already gone on their way.'];
  a.insight=Math.min(100,(a.insight??50)+1);a.travelJournal??=[];a.travelJournal.push({...event,choice});if(a.travelJournal.length>100)a.travelJournal.shift();}
 delete e.encounters[id];
 return out;
}

export function venueAction(w,id,action,opts={}){
 const a=w.actors[id],e=w.exploration,p=w.geography?.places[e?.locations[id]];
 if(!a?.alive||!p||p.region!==a.regionId)throw Error('Venue unavailable');
 const why=localBlock(w,id);if(why)throw Error(why);
 if(action==='lodging'&&w.lodging?.stays?.[id])throw Error('You have already retired for the night');
 const rules={meal:['tavern',3,2,'You have eaten twice already today'],lodging:['tavern',5,1,'You already have a room for tonight'],research:['library',2,1,'You have studied here today: more learning needs another day']};
 // A monastery keeps a guest house (meals and beds for an offering) and a scriptorium (study) instead of an inn.
 const abbey=p.type==='religious',ALMS={meal:2,lodging:3,research:2};
 let rule=rules[action];if(rule&&abbey)rule=[p.type,ALMS[action],rule[2],rule[3]];
 if(!rule||p.type!==rule[0])throw Error(p.type==='religious'||rules[action]?.[0]==='tavern'&&p.type!=='tavern'?'There is no '+(rules[action]?.[0]??'place for that')+' here: '+(abbey?'the guest house serves travellers':'look for the town tavern'):'Activity unavailable');
 // Authoritative tavern opening hours (06:00–23:00): enforced whenever the world clock is running or an explicit hour is provided.
 if(p.type==='tavern'&&(opts.hour!==undefined||Number.isFinite(w?.clock?.nextTickAt))){
  const h=opts.hour??hourOf(w);
  if(!isTavernOpen(h))throw Error(p.name+' is closed for the night (open 06:00\u201323:00; reopens at 06:00).');
 }
 if(a.gold<rule[1])throw Error('Not enough gold: '+rule[1]+' needed');
 const today=a.venueDay?.day===w.day?a.venueDay:(a.venueDay={day:w.day,counts:{}});if((today.counts[action]??0)>=rule[2])throw Error(rule[3]);today.counts[action]=(today.counts[action]??0)+1;transferGold(w,'actor:'+id,'region:'+a.regionId,rule[1],action);
 if(action==='meal')a.food+=5;
 if(action==='lodging')a.health=Math.min(100,(a.health??100)+5);
 if(action==='research')a.learning=Math.min(100,(a.learning??50)+1);
 a.travelJournal??=[];a.travelJournal.push({day:w.day,place:p.id,kind:action});a.travelJournal=a.travelJournal.slice(-100);
}

// ---- Road encounters v2: mid-journey stops (lane #12) -------------------------------------------------------------
// Behind the server switch ROAD_ENCOUNTERS_V2, OFF by default. While it is off, explorationTick runs arrivalTick
// alone and server.js sends /road-encounter to resolveEncounter, exactly as before (tests/road-encounters-v2.test.js
// compares N simulated days against the old code path).
//
// THE RULES NICHOLAS APPROVED (mailbox #12, 2026-12-21):
//  1. Frequency: a seeded base of 30% per eligible travel day, adjusted by the real population of the region, the
//     road under the party (more on main roads and along live trade routes, fewer on trails and in wilderness) and the
//     territory. One active encounter at most; one roll per journey per day and per checkpoint (day of progress), never on the
//     arrival day (the arrival encounter keeps its own roll), so the two can never fire on the same day.
//  2. Help (optional): only what an existing system supports, with the cost and preconditions shown first. Gold, as
//     a gift through relationships.js (real transfer, its own trust gain). Food and protection: no existing mechanic
//     moves food between people or escorts a traveller, so they are NOT offered (ROAD_GAPS).
//  3. Patrols question travellers (the conversation, conversation-access.js). A toll needs existing territorial
//     authority or law: none exists for a traveller on the road (ROAD_GAPS), so no toll is offered. No search,
//     confiscation, compelled help, combat or death.
// Later direction (Nicholas, CLIVE-CONTINUATION-131): some stops may be robbers. That is road-hostile.js, behind its own
// switch (ROAD_HOSTILE, OFF); without it everything in this section stays exactly as approved.
// The weights below are the lane's tunable defaults for "adjusted by population, road and territory" (not separately
// approved numbers: see ROAD_TUNING_NOTE). The switch itself, and turning this on anywhere live, is Nicholas's call.
export const ROAD_RATE = Object.freeze({
  base: 0.30,                                                        // approved: per eligible travel day
  road: Object.freeze({highway: 1.25, road: 1.1, track: 0.9, trail: 0.6, sea: 0}), // the road class under the party
  wilderness: 0.75, wildTerrain: Object.freeze(['mountains', 'forest']),          // territory: the place last passed
  tradeStep: 0.1, tradeMax: 0.3,                                     // +10% per caravan on the road in this region, at most +30%
  populationMin: 0.5, populationMax: 1.5,                            // sqrt(eligible adults here / the mean per region), clamped
  cap: 0.6,                                                          // never more than this per day, whatever the adjustments
});
export const ROAD_TUNING_NOTE = 'base 30% is approved; the adjustment weights in ROAD_RATE are tunable lane defaults for Nicholas to confirm';
export const ROAD_GAPS = Object.freeze({
  helpFood: 'No existing mechanic moves provisions (actor.food) from one person to another; food help is not offered.',
  helpProtection: 'No existing escort or protection mechanic for a person met on the road; protection is not offered.',
  patrolToll: 'No existing road toll, territorial toll law or decree lets anyone charge a traveller on the road. The only tolls are the ferry toll (travel-network.js TOLL, paid once at departure by personalTravel) and the market toll on sales (commerce.js marketToll). No toll is offered.',
});
// Safety default (lane choice, documented for Nicholas): the most world days a stop holds even a PRESENT player's
// party before the meeting lapses and the journey goes on. An open, polling browser tab counts as present, so without
// a cap a player who walked away from an open tab would be held for hours.
export const ROAD_HOLD_DAYS = 1;
let roadConfig = {enabled: false, base: ROAD_RATE.base, holdDays: ROAD_HOLD_DAYS, now: null};
export function configureRoadEncounters(c = {}) {
  const rate = Number(c.base ?? ROAD_RATE.base), hold = Number(c.holdDays ?? ROAD_HOLD_DAYS);
  roadConfig = {enabled: c.enabled === true, base: Number.isFinite(rate) ? Math.min(1, Math.max(0, rate)) : ROAD_RATE.base, holdDays: Number.isInteger(hold) ? Math.min(7, Math.max(0, hold)) : ROAD_HOLD_DAYS,
    adjust: c.adjust !== false, now: typeof c.now === 'function' ? c.now : null};
  return roadEncountersConfig();
}
export const roadEncountersConfig = () => ({enabled: roadConfig.enabled, base: roadConfig.base, holdDays: roadConfig.holdDays});
const envNum = (v, d) => v == null || String(v).trim() === '' ? d : Number(v);
export function roadEncounterConfigFromEnv(env = process.env) {
  return {enabled: /^(1|on|yes|true)$/i.test(String(env.ROAD_ENCOUNTERS_V2 ?? '').trim()), base: envNum(env.ROAD_ENCOUNTERS_V2_BASE, ROAD_RATE.base), holdDays: envNum(env.ROAD_ENCOUNTERS_V2_HOLD_DAYS, ROAD_HOLD_DAYS)};
}
// A world saved while the switch was on and loaded with it off: every held party goes on (nothing is charged) and the
// mid-journey stops lapse, so the old code path never meets a paused journey. Returns how many were released.
export function releaseRoadPauses(w) {
  const e = w.exploration; if (!e) return 0;
  let n = 0;
  for (const id of Object.keys(e.journeys ?? {})) if (e.journeys[id]?.paused) { resumeRoad(w, id, 'switched off'); n++; }
  for (const [id, enc] of Object.entries(e.encounters ?? {})) if (enc?.road) { delete e.encounters[id]; n++; }
  return n;
}

// The kind follows the real person's own active work: no invented identities.
const ROAD_KINDS = [['soldier', 'patrol'], ['diplomat', 'messenger'], ['explorer', 'messenger'], ['merchant', 'traveling merchant'], ['scholar', 'wandering scholar'], ['clergy', 'roadside pilgrim']];
export function roadKind(b) {
  const on = new Set(Object.entries(b?.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k));
  return ROAD_KINDS.find(([p]) => on.has(p))?.[1] ?? 'local storyteller';
}
// Who can stop a traveller: the same adults the arrival encounter draws from (no minors, no provisional ages, no
// concealed heirs, no players, accounts or Rowan, nobody travelling or held), in the traveller's region.
function roadContactOk(w, id, x, regionId) {
  const e = w.exploration;
  return !!x && x.id !== id && x.alive && x.kind === 'npc' && !x.accountId && x.id !== 'rowan' && x.age >= 18 && x.provisionalAge !== true && !isMinor(w, x) &&
    x.regionId === regionId && !w.travel?.[x.id] && !e?.journeys?.[x.id] && !w.warLedger?.captives?.[x.id];
}
function roadContacts(w, id, regionId) {
  const hidden = hiddenHeirs(w, id);
  return Object.values(w.actors).filter(x => !hidden.has(x.id) && roadContactOk(w, id, x, regionId)).sort((a, b) => a.id.localeCompare(b.id));
}
// Still on the road beside the traveller (alive, same region, not gone on, not held). Whether they will TALK is
// conversation-access.js's decision, made at the moment of talking.
function contactPresent(w, id, enc) {
  const a = w.actors[id], b = w.actors[enc?.contact], e = w.exploration;
  return a?.alive && b?.alive && b.id !== id && b.regionId === (enc.region ?? a.regionId) && !w.travel?.[b.id] && !e?.journeys?.[b.id] && !w.warLedger?.captives?.[b.id] ? b : null;
}
// Shown by name: present, and never a concealed heir or a minor (by age, provisional age or account band).
function contactShown(w, id, enc) {
  const b = contactPresent(w, id, enc);
  return b && !hiddenHeirs(w, id).has(b.id) && !isMinor(w, b) ? b : null;
}
const needsConsent = b => b.kind === 'player' || !!b.accountId || b.id === 'rowan';
// The last place on the party's road it has reached, and the next one (the same walk as stopPlan).
export function roadPlace(w, j) {
  const r = j?.route; if (!r?.edges?.length || !Array.isArray(r.via) || r.via.length !== r.edges.length + 1) return null;
  const lens = routeLegs(w, r).map(l => l.length), sum = lens.reduce((x, y) => x + y, 0) || 1;
  const departed = j.departed ?? j.due - 1, total = Math.max(1, j.due - departed), walked = Math.max(0, Math.min(total, w.day - departed)) / total * sum;
  let k = 0, run = 0; while (k < lens.length && run + lens[k] <= walked + 1e-6) { run += lens[k]; k++; }
  return {passed: r.via[k], next: r.via[Math.min(k + 1, r.via.length - 1)], road: transport(w).edges[r.edges[Math.min(k, r.edges.length - 1)]]?.cls ?? null};
}
// The region under the party: the region of the last place on its own road it has actually reached (roadPlace, by
// length walked). Reached means seen: the traveller stands in it. Before the first place (or with no stored road) it
// is the traveller's own region. Nobody from any other region, and no region not yet reached, is ever drawn.
export function roadRegion(w, id, j = w.exploration?.journeys?.[id]) {
  const a = w.actors[id], p = w.geography?.places?.[roadPlace(w, j)?.passed];
  return p?.region && w.regions?.[p.region] ? p.region : a?.regionId ?? null;
}
// The day's chance of a stop for this traveller, and why (approved rule 1). Seeded only through draw() at the caller.
export function roadRate(w, id, j = w.exploration?.journeys?.[id]) {
  const a = w.actors[id]; if (!a || !j) return {rate: 0, factors: null};
  if (roadConfig.adjust === false) return {rate: roadConfig.base, factors: null};
  const at = roadPlace(w, j), place = w.geography?.places?.[at?.passed], R = ROAD_RATE;
  const road = at?.road == null ? 1 : R.road[at.road] ?? 1;
  const territory = R.wildTerrain.includes(place?.terrain) ? R.wilderness : 1;
  const adults = {}; for (const x of Object.values(w.actors)) if (x.alive && x.kind === 'npc' && !x.accountId && x.age >= 18) adults[x.regionId] = (adults[x.regionId] ?? 0) + 1;
  const counts = Object.keys(w.regions ?? {}).map(r => adults[r] ?? 0), mean = counts.reduce((x, y) => x + y, 0) / Math.max(1, counts.length);
  const here = roadRegion(w, id, j), population = (adults[here] ?? 0) ? Math.min(R.populationMax, Math.max(R.populationMin, Math.sqrt((adults[here] ?? 0) / Math.max(1, mean)))) : 0;
  // live trade: merchant caravans on the march (army-movement / enterprise commercial journeys) to or from this region
  const caravans = Object.entries(w.travel ?? {}).filter(([cid, t]) => t?.commercial && (w.actors[cid]?.regionId === here || t.destination === here || w.geography?.places?.[t.destination]?.region === here)).length;
  const trade = 1 + Math.min(R.tradeMax, caravans * R.tradeStep);
  const rate = Math.min(R.cap, roadConfig.base * road * territory * population * trade);
  return {rate: Math.round(rate * 1e4) / 1e4, factors: {region: here, base: roadConfig.base, road: at?.road ?? null, roadFactor: road, terrain: place?.terrain ?? null, territory, population: Math.round(population * 1e3) / 1e3, caravans, trade}};
}
// Present: a player-controlled character whose player is active right now (absence.js, server-recorded presence).
function roadPresent(w, id) { return !!controllingAccount(w, id) && !characterAbsent(w, id, roadConfig.now ? {now: roadConfig.now()} : {}); }
function resumeRoad(w, id, how) {
  const e = w.exploration, j = e.journeys?.[id];
  if (j?.paused) { j.lastPause = {day: j.paused.day, at: j.paused.at, held: j.paused.held ?? 0, resumed: w.day, how}; delete j.paused; }
  if (e.encounters?.[id]?.road) delete e.encounters[id];
  return j ?? null;
}
function roadEncounterTick(w, secret) {
  const e = w.exploration; if (!e) return;
  const resumed = new Set();
  hostileRoadsTick(w);
  // 1. Held parties. A present player's party stays where it stopped: the day passes and its departure and arrival
  //    move on by that day, so no progress is lost and none is gained, for at most holdDays days; after that the
  //    meeting lapses and the journey goes on, uncharged for that day. RIGHT OF ABSENCE: an absent player's party is
  //    never held: at the first day tick after the stop the meeting lapses and the journey goes on as if it had never
  //    stopped (that day is not charged). Nothing is taken or given either way. An absent player is not stopped in the
//    first place (step 2); this release covers a player who was present at the stop and has gone since.
  for (const [id, j] of Object.entries(e.journeys)) {
    if (!j?.paused) continue;
    if (!e.encounters[id]?.road) { resumeRoad(w, id, 'lapsed'); resumed.add(id); continue; }
    if (!roadPresent(w, id)) { resumeRoad(w, id, 'absent'); resumed.add(id); continue; }
    if ((j.paused.held ?? 0) >= roadConfig.holdDays) { resumeRoad(w, id, 'lapsed'); resumed.add(id); continue; }
    j.departed = (j.departed ?? j.due - 1) + 1; j.due += 1; j.paused.held = (j.paused.held ?? 0) + 1;
  }
  arrivalTick(w, secret);
  // a stop whose journey ended or was replaced (turned back, captured) goes with it
  for (const [id, enc] of Object.entries(e.encounters)) if (enc?.road && !e.journeys[id]?.paused) delete e.encounters[id];
  // 2. Checkpoints (approved rule 1): one roll per journey per world day and per place on its road, for a player-
  //    controlled adult on a whole day on the road. Never on the arrival day (arrivalTick keeps the arrival roll), never
  //    while any encounter is pending (one active encounter), never the day a stop lapsed or was released.
  if (!(roadConfig.base > 0)) return;
  for (const [id, j] of Object.entries(e.journeys)) {
    if (j.paused || resumed.has(id) || e.encounters[id]) continue;
    const departed = j.departed ?? j.due - 1; if (!(w.day > departed && w.day < j.due)) continue;
    const a = w.actors[id];
    if (!a?.alive || isMinor(w, a) || !controllingAccount(w, id) || w.warLedger?.captives?.[id] || w.travel?.[id]) continue;
    if (!roadPresent(w, id)) continue; // RIGHT OF ABSENCE: an absent player is never stopped at all (no roll is spent)
    // a checkpoint is a whole day of progress on this journey (days walked, which a hold does not change), so a party
    // held and sent on again is never rolled twice for the same stretch of road
    const at = roadPlace(w, j)?.passed ?? journeyOrigin(w, id, j), step = w.day - departed, checks = j.roadChecks ??= {day: null, steps: []};
    if (checks.day === w.day || checks.steps.includes(step)) continue;
    checks.day = w.day; checks.steps.push(step); if (checks.steps.length > 64) checks.steps.shift();
    const {rate} = roadRate(w, id, j);
    if (draw(secret, id, w.day, 'road-checkpoint') >= rate) continue;
    const region = roadRegion(w, id, j), locals = roadContacts(w, id, region); if (!locals.length) continue; // nobody there: no stop
    const b = locals[Math.floor(draw(secret, id, w.day, 'road-checkpoint-contact') * locals.length) % locals.length];
    j.setOut ??= departed; // the real day of setting out stays put while the party is held
    e.encounters[id] = {day: w.day, place: at, region, ...(hostileStop(w, id, region, locals, secret) ?? {contact: b.id, name: b.name, kind: roadKind(b)}), road: true};
    j.paused = {day: w.day, at, held: 0};
  }
}

// What the traveller sees (desktop and phone read the same shape from /exploration). Re-checked on every read: a
// contact who has since become unreachable (a concealed heir, a minor or provisional age, an account, gone on) is
// shown as nobody, and only moving on is offered.
// Optional help (approved rule 2): gold, given through the existing gift (relationships.js): a real transfer from your
// purse to theirs, at most one gift to a person a day, never to a rival or between an adult and an unrelated minor; the
// trust they gain is that system's own (1 + gold/10, at most 10). Amounts offered are what you can afford of 1, 5, 10.
// Food and protection have no existing mechanic and are not offered (ROAD_GAPS).
export const HELP_AMOUNTS = Object.freeze([1, 5, 10]);
const giftTrust = gold => Math.min(10, 1 + Math.floor(gold / 10)); // relationships.js gift(): disclosed before, checked by test
function roadHelpOffer(w, id, b) {
  const a = w.actors[id], gifts = w.society?.relationships?.gifts ?? {};
  // the gift's own rule: both in the same kingdom (relationships.js pair). A traveller counts as in the kingdom they set
  // out from until they arrive, so across a border the gift system refuses, and so does this offer, saying why.
  const why = b.regionId !== a.regionId ? displayName(w, b) + ' is not nearby for a gift: you count as in ' + (w.regions?.[a.regionId]?.name ?? 'your own kingdom') + ' until you arrive'
    : b.relationships?.[id]?.bond === 'rival' ? displayName(w, b) + ' will not accept gifts from a rival'
    : gifts[id + '>' + b.id] === w.day ? 'You have already given ' + displayName(w, b) + ' a gift today'
    : isMinor(w, a) ? 'Gifts involving minors are only possible within the family' : (a.gold ?? 0) < 1 ? 'You have no gold to give' : null;
  const options = why ? [] : HELP_AMOUNTS.filter(g => g <= (a.gold ?? 0)).map(gold => ({gold, cost: gold + ' gold from your purse to theirs', trustGain: giftTrust(gold)}));
  return {choice: 'help', kind: 'gold', label: 'Help ' + displayName(w, b) + ' with gold', available: !why, ...(why ? {why} : {}), options,
    terms: 'A gift of your own gold: it leaves your purse for theirs, and they trust you a little more (shown per amount). Optional; one gift to a person a day.',
    unsupported: ['food', 'protection']};
}
const GO_ON = [{choice: 'continue', label: 'Resume your journey', available: true}, {choice: 'ignore', label: 'Pass by without stopping', available: true}];
export function roadEncounterView(w, id) {
  const e = w.exploration, enc = e?.encounters?.[id]; if (!enc?.road) return null;
  if (enc.hostile) return hostileView(w, id, enc);
  const j = e.journeys?.[id], a = w.actors[id], b = contactShown(w, id, enc), place = w.geography?.places?.[enc.place];
  const base = {day: enc.day, place: enc.place, placeName: place?.name ?? null, kind: enc.kind, road: true, paused: !!j?.paused, held: j?.paused?.held ?? 0, spoken: !!enc.spoken};
  if (!b) return {...base, contact: null, name: null, figure: null, gone: true, choices: GO_ON};
  const access = conversationAccess(w, id, b.id, {residence: residenceOf}), name = displayName(w, b);
  const choices = [];
  const talkWhy = !access.allowed ? access.reason : needsConsent(b) ? 'Conversation requires consent' : null;
  // a patrol questions travellers (approved rule 3): answering is the same conversation, never compelled
  if (!enc.spoken) choices.push({choice: 'talk', label: enc.kind === 'patrol' ? 'Answer the patrol\'s questions (' + name + ')' : 'Talk with ' + name, available: !talkWhy, ...(talkWhy ? {why: talkWhy} : {})});
  if (enc.kind === 'traveling merchant') {
    const r = w.regions?.[a?.regionId];
    choices.push({choice: 'trade', label: 'Trade at ' + (r?.name ?? 'local') + ' market prices', available: !!r, region: r?.id ?? null,
      goods: Object.keys(r?.market ?? {}).sort().map(good => ({good, stock: r.market[good], buy: r.market[good] > 0 ? marketQuote(r, good, 1, true) : null, sell: marketQuote(r, good, 1, false), carried: a?.inventory?.[good] ?? 0}))});
  }
  const help = roadHelpOffer(w, id, b); if (help) choices.push(help);
  return {...base, contact: b.id, name, figure: figureHint(b), access: {allowed: access.allowed, code: access.code, reason: access.reason, trust: access.trust}, choices: [...choices, ...GO_ON]};
}

// What they say: the same conversation voice as the arrival encounter. A messenger's word and a patrol's word carry
// only what the traveller can already see: their own region (visibility.js observes only that) and their own road.
function roadDialogue(w, a, b, enc) {
  const region = w.regions?.[a.regionId], place = w.geography?.places?.[enc.place], shown = displayName(w, b);
  const next = w.geography?.places?.[roadPlace(w, w.exploration.journeys?.[a.id])?.next]?.name;
  const opener = {'traveling merchant': 'Prices are up on the roads. Buy where the harvest was good, sell where it failed.',
    'wandering scholar': 'I go from library to library. Every town keeps a different memory of the old crown.',
    'roadside pilgrim': 'I walk to the shrines. Pray with me a moment, if you have the time.',
    'local storyteller': 'Sit a moment and I will tell you how this place got its name.',
    patrol: 'We keep this road. ' + (next ? 'The way on to ' + next + ' is open.' : 'The way on is open.') + ' Go in peace.',
    messenger: 'I carry word along the roads of ' + (region?.name ?? 'this realm') + (region?.weather?.condition ? ': ' + region.weather.condition + ' weather on the way.' : '.')}[enc.kind];
  const lines = renderConversation({name: shown, day: w.day, news: []}, {first: !a.conversations?.some(c => c.other === b.id), trust: socialTrust(b, a.id), professions: Object.entries(b.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k),
    personality: b.personality ?? {}, where: place?.type ?? 'town', placeName: place?.name, weather: region?.weather?.condition ?? null, day: w.day, hostRank: a.rank ?? 0, speakerRank: b.rank ?? 0});
  return [lines[0], ...(opener ? [shown + ': ' + opener] : []), ...lines.slice(1)];
}
// Talk through conversation-access.js, refusals first and in the same order as tavernConversation: minors and
// concealed heirs, then consent (never satisfiable on the road: such people are not drawn), then the access decision.
function roadTalk(w, id, enc) {
  const a = w.actors[id], b = contactPresent(w, id, enc);
  if (!b) throw Error('They have already gone on their way');
  const access = conversationAccess(w, id, b.id, {residence: residenceOf});
  if (access.code === 'minor' || access.code === 'unavailable') throw Error(access.reason);
  if (needsConsent(b) && w.exploration.consent?.[id + ':' + b.id] !== w.day) throw Error('Conversation requires consent');
  if (!access.allowed) throw Error(access.reason);
  if (enc.spoken) throw Error('You have already spoken with ' + displayName(w, b));
  rememberMeeting(w, id, b.id, 'road encounter');
  const dialogue = roadDialogue(w, a, b, enc);
  enc.spoken = true;
  a.insight = Math.min(100, (a.insight ?? 50) + 1); // the arrival encounter's existing reward for listening, unchanged
  a.travelJournal ??= []; a.travelJournal.push({day: enc.day, place: enc.place, contact: enc.contact, name: enc.name, kind: enc.kind, road: true, choice: 'talk'}); if (a.travelJournal.length > 100) a.travelJournal.shift();
  return {dialogue, present: true, age: b.age, access: {tier: access.tier, code: access.code, reason: access.reason}};
}
// POST /road-encounter while the switch is on. Arrival encounters keep resolveEncounter (listen/continue) unchanged.
//  talk | approach  conversation-access.js and the conversation voice; the party stays stopped
//  listen           the old one-step answer (Rowan, agents, the slice): talk if they will, then go on
//  trade            world.js trade at the traveller's own region's market (local prices); travelling merchants only
//  help {gold}      relationships.js gift: your gold to them, their trust in you; optional, party stays stopped
//  continue|ignore  resume the journey; nothing is charged
export function roadEncounterAction(w, id, body = {}, secret = '') {
  const a = w.actors[id], e = w.exploration, enc = e?.encounters?.[id];
  if (!enc?.road) return resolveEncounter(w, id, body.choice);
  if (!a?.alive) throw Error('No available encounter');
  if (enc.hostile) return hostileAction(w, id, body, secret, () => resumeRoad(w, id, 'robbers'));
  const choice = String(body.choice ?? ''), b = contactShown(w, id, enc);
  const out = {choice, road: true, kind: enc.kind, place: enc.place, placeName: w.geography?.places?.[enc.place]?.name ?? null, contact: b?.id ?? null, name: b ? displayName(w, b) : null, dialogue: []};
  if (choice === 'talk' || choice === 'approach') return {...out, ...roadTalk(w, id, enc), paused: true};
  if (choice === 'listen') {
    try { Object.assign(out, roadTalk(w, id, enc)); } catch (err) { out.dialogue = [err.message]; out.refused = true; }
    resumeRoad(w, id, 'listen');
    return {...out, paused: false, resumed: true};
  }
  if (choice === 'trade') {
    if (enc.kind !== 'traveling merchant') throw Error('Only a travelling merchant trades on the road');
    if (!b) throw Error('They have already gone on their way');
    const price = marketTrade(w, id, body.good, body.count, body.buy === true);
    return {...out, good: body.good, count: body.count, buy: body.buy === true, price, paused: true};
  }
  if (choice === 'continue' || choice === 'ignore') {
    resumeRoad(w, id, choice);
    return {...out, paused: false, resumed: true, due: e.journeys?.[id]?.due ?? null};
  }
  if (choice === 'help') {
    if (body.kind === 'food') throw Error(ROAD_GAPS.helpFood);
    if (body.kind === 'protection') throw Error(ROAD_GAPS.helpProtection);
    if (!b) throw Error('They have already gone on their way');
    const gold = Number(body.gold), before = a.gold ?? 0;
    const r = relationshipAction(w, id, {action: 'gift', other: b.id, gold});
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: enc.place, contact: b.id, kind: enc.kind, road: true, choice: 'help', gold}); if (a.travelJournal.length > 100) a.travelJournal.shift();
    return {...out, help: 'gold', gold, spent: before - (a.gold ?? 0), trustGain: r.trustGain, paused: true};
  }
  // Not offered and refused (approved rule 3 and the gaps): no toll, search, confiscation, demand or fight.
  throw Error('No available encounter');
}
