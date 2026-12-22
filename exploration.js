import {mayExplore} from './army-movement.js';
import {rememberMeeting,renderConversation,socialTrust} from './social-memory.js';
import {boutView} from './personal-combat.js';
import {initializeGeography} from './geography.js';
import {transferGold,canSpendTurn,spendTurn} from './integration.js';
import {draw} from './variation.js';
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName,humanize,figureHint} from './npc-identity.js';
import {planRoute,storedRoute,nodeFor,transport,routeLegs} from './travel-network.js';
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
 return {location,town:localTown(w,location),venue:here?.type??null,contacts,journey:e.journeys[id]??null,encounter:e.encounters[id]?{...e.encounters[id],name:humanize(w,e.encounters[id].name),figure:figureHint(w.actors[e.encounters[id].contact])}:null,bout:boutView(w,id),places:Object.values(g.places).filter(p=>p.region===a.regionId&&['village','city','tavern','library','fortress','religious','fiefdom'].includes(p.type)),neighborPlaces:Object.values(g.places).filter(p=>(w.regions[a.regionId].neighbors??[]).includes(p.region)&&['city','village'].includes(p.type)).map(p=>({id:p.id,name:p.name,region:w.regions[p.region].name})),neighbors:w.regions[a.regionId].neighbors??[]};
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
 if(Object.values(w.missions??{}).some(m=>m.status==='active'&&m.assignment?.actorId===id))return 'You are on an assigned mission';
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
 const m=travelMode(w,id,army?'foot':mode);if(!m)return {ok:false,why:'You have no horse or camel to ride'};
 const route=planRoute(w,explorationMap(w,id).location,destination,{mode:m});
 if(!route)return {ok:false,why:'No road or crossing reaches that place'};
 const rations=army?armyRations(a.soldiers,route.days):0,need=route.food+rations;
 const lacks=a.food<need?'Insufficient provisions: '+need+' food needed'+(rations?' ('+route.food+' for you, '+rations+' for your '+a.soldiers+' soldiers)':''):a.gold<route.toll?'Ferry toll of '+route.toll+' gold needed':null;
 return {ok:!lacks,why:lacks,route:rations?{...route,food:need,personalFood:route.food,armyFood:rations}:route,army:army?{soldiers:a.soldiers,rations}:null};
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
 const plan=stopPlan(w,id);if(!plan)throw Error('No settlement to stop at before your destination');
 const a=w.actors[id],j=w.exploration.journeys[id];
 a.food=(a.food??0)+plan.refund;
 Object.assign(j,{setOut:j.setOut??j.departed,destination:plan.at,departed:plan.departed,due:plan.due,food:Math.max(0,(j.food??0)-plan.refund),route:plan.route,stopped:w.day});
 return {at:plan.at,due:plan.due,refund:plan.refund};
}
export function rerouteJourney(w,id){
 const plan=reroutePlan(w,id);if(!plan)throw Error('No shorter road from here');
 const a=w.actors[id],j=w.exploration.journeys[id];
 if(plan.food>0&&(a.food??0)<plan.food)throw Error('Insufficient provisions: '+plan.food+' more food needed');
 a.food=(a.food??0)-plan.food;
 Object.assign(j,{setOut:j.setOut??j.departed,departed:plan.departed,due:plan.due,food:Math.max(0,(j.food??0)+plan.food),route:plan.route,rerouted:w.day});
 return {due:plan.due,saves:plan.saves,food:-plan.food,from:plan.from};
}
export function cancelJourney(w,id){
 const a=w.actors[id],e=w.exploration,j=e?.journeys?.[id];
 if(!a?.alive||!j)throw Error('No journey to cancel');
 const plan=turnBackPlan(w,id);
 if(plan.kind==='none')throw Error('You are already on your way back');
 if(plan.kind==='return'){
  if((a.food??0)<plan.shortfall)throw Error('Insufficient provisions to turn back: '+plan.shortfall+' more food needed; press on instead');
  a.food=(a.food??0)+plan.refund-plan.shortfall;
  const total=Math.max(1,j.due-(j.departed??j.due-1)),r=j.route,back=r?.edges?.length?{...r,from:r.to,to:r.from,edges:[...r.edges].reverse(),via:[...(r.via??[])].reverse(),days:total}:null;
  // progress on the reversed road starts where the party stands: (total - elapsed) of total days already behind it
  e.journeys[id]={destination:plan.to,origin:j.origin,setOut:w.day,departed:w.day-(total-plan.days),due:w.day+plan.days,food:0,returning:true,turnedBackFrom:j.destination,turnedBackDay:w.day,...(back?{route:back}:{})};
  return {at:plan.to,returning:true,due:w.day+plan.days,refund:plan.refund,shortfall:plan.shortfall};
 }
 a.food=(a.food??0)+plan.refund;
 delete e.journeys[id];
 return {at:plan.to,refund:plan.refund};
}
export function explorationTick(w,secret){
 const e=w.exploration;if(!e)return;
 for(const [id,j] of Object.entries(e.journeys)){
  const a=w.actors[id];if(!a?.alive||a.regionId!==j.origin||w.warLedger?.captives?.[id]){delete e.journeys[id];continue;}
  if(j.due>w.day)continue;
  const p=w.geography.places[j.destination];delete e.journeys[id];if(!p)continue;
  a.regionId=p.region;e.locations[id]=p.id;
  const options=['traveling merchant','wandering scholar','roadside pilgrim','local storyteller'];
  const roll=draw(secret,id,w.day,'road-encounter');
  const hidden=hiddenHeirs(w,id);const locals=Object.values(w.actors).filter(x=>x.id!==id&&x.alive&&x.kind==='npc'&&!x.accountId&&x.age>=18&&!isMinor(w,x)&&!hidden.has(x.id)&&x.regionId===p.region&&!w.travel?.[x.id]&&!e.journeys[x.id]&&!w.warLedger?.captives?.[x.id]).sort((a,b)=>a.id.localeCompare(b.id));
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

export function venueAction(w,id,action){
 const a=w.actors[id],e=w.exploration,p=w.geography?.places[e?.locations[id]];
 if(!a?.alive||!p||p.region!==a.regionId)throw Error('Venue unavailable');
 const why=localBlock(w,id);if(why)throw Error(why);
 const rules={meal:['tavern',3,2,'You have eaten twice already today'],lodging:['tavern',5,1,'You already have a room for tonight'],research:['library',2,1,'You have studied here today: more learning needs another day']};
 // A monastery keeps a guest house (meals and beds for an offering) and a scriptorium (study) instead of an inn.
 const abbey=p.type==='religious',ALMS={meal:2,lodging:3,research:2};
 let rule=rules[action];if(rule&&abbey)rule=[p.type,ALMS[action],rule[2],rule[3]];
 if(!rule||p.type!==rule[0])throw Error(p.type==='religious'||rules[action]?.[0]==='tavern'&&p.type!=='tavern'?'There is no '+(rules[action]?.[0]??'place for that')+' here: '+(abbey?'the guest house serves travellers':'look for the town tavern'):'Activity unavailable');
 if(a.gold<rule[1])throw Error('Not enough gold: '+rule[1]+' needed');
 const today=a.venueDay?.day===w.day?a.venueDay:(a.venueDay={day:w.day,counts:{}});if((today.counts[action]??0)>=rule[2])throw Error(rule[3]);today.counts[action]=(today.counts[action]??0)+1;transferGold(w,'actor:'+id,'region:'+a.regionId,rule[1],action);
 if(action==='meal')a.food+=5;
 if(action==='lodging')a.health=Math.min(100,(a.health??100)+5);
 if(action==='research')a.learning=Math.min(100,(a.learning??50)+1);
 a.travelJournal??=[];a.travelJournal.push({day:w.day,place:p.id,kind:action});a.travelJournal=a.travelJournal.slice(-100);
}
