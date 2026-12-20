import {mayExplore} from './army-movement.js';
import {rememberMeeting,renderConversation,socialTrust} from './social-memory.js';
import {initializeGeography} from './geography.js';
import {transferGold,canSpendTurn,spendTurn} from './integration.js';
import {draw} from './variation.js';
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {planRoute,storedRoute,nodeFor} from './travel-network.js';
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
 const here=g.places[location];const contacts=here?.type==='tavern'?Object.values(w.actors).filter(b=>b.id!==id&&b.alive&&b.age>=18&&a.age>=18&&b.regionId===a.regionId&&e.locations[b.id]===location&&!e.journeys[b.id]&&!w.travel?.[b.id]&&!w.warLedger?.captives?.[b.id]).map(b=>({id:b.id,name:b.name,requiresConsent:b.kind==='player'||!!b.accountId||b.id==='rowan'})):[];
 return {location,town:localTown(w,location),venue:here?.type??null,contacts,journey:e.journeys[id]??null,encounter:e.encounters[id]??null,places:Object.values(g.places).filter(p=>p.region===a.regionId&&['village','city','tavern','library','fortress','religious','fiefdom'].includes(p.type)),neighborPlaces:Object.values(g.places).filter(p=>(w.regions[a.regionId].neighbors??[]).includes(p.region)&&['city','village'].includes(p.type)).map(p=>({id:p.id,name:p.name,region:w.regions[p.region].name})),neighbors:w.regions[a.regionId].neighbors??[]};
}
// Why a journey cannot start, or null. Shared by the journey itself and the route preview so the player is
// told exactly what blocks them (a pending road encounter no longer does: setting out again moves on from it).
export function travelBlock(w,id,destination){
 const a=w.actors[id];if(!a?.alive)return 'Living traveler required';
 const view=explorationMap(w,id),p=w.geography.places[destination],r=w.regions[a.regionId];
 if(!p)return 'Unknown destination';
 if(destination===view.location)return 'You are already here';
 if(view.journey)return 'You are already on the road';
 if(w.travel?.[id])return 'Your army is marching: halt the march to travel on your own';
 if(w.warLedger?.captives?.[id])return 'You are held captive';
 if(Object.values(w.missions??{}).some(m=>m.status==='active'&&m.assignment?.actorId===id))return 'You are on an assigned mission';
 if(!mayExplore(w,id,p))return (a.soldiers>0&&!w.encampments?.[id])?'Your soldiers need you: encamp or delegate the army first':'Your army is encamped in another kingdom';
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
export function travelPlan(w,id,destination){
 const why=travelBlock(w,id,destination);if(why)return {ok:false,why};
 const a=w.actors[id],route=planRoute(w,explorationMap(w,id).location,destination,{mode:'foot'});
 if(!route)return {ok:false,why:'No road or crossing reaches that place'};
 const lacks=a.food<route.food?'Insufficient provisions: '+route.food+' food needed':a.gold<route.toll?'Ferry toll of '+route.toll+' gold needed':null;
 return {ok:!lacks,why:lacks,route};
}
export function personalTravel(w,id,destination){
 const local=walkLocal(w,id,destination);if(local)return local;
 const plan=travelPlan(w,id,destination);
 if(!plan.ok)throw Error(plan.route?plan.why:'Travel unavailable: '+plan.why);
 const a=w.actors[id],e=w.exploration,route=plan.route;
 if(e.encounters[id])resolveEncounter(w,id,'continue');
 a.food-=route.food;if(route.toll)transferGold(w,'actor:'+id,'region:'+a.regionId,route.toll,'ferry toll');
 e.journeys[id]={destination,origin:a.regionId,due:w.day+route.days,departed:w.day,food:route.food,route:storedRoute(route)};
 return e.journeys[id];
}
export function cancelJourney(w,id){
 const a=w.actors[id],e=w.exploration,j=e?.journeys?.[id];
 if(!a?.alive||!j)throw Error('No journey to cancel');
 const total=Math.max(1,j.due-(j.departed??j.due-1)),left=Math.max(0,j.due-w.day),spent=j.food??0;
 const refund=Math.floor(spent*Math.min(1,left/total));a.food=(a.food??0)+refund;
 delete e.journeys[id];
 return {at:e.locations[id]??a.regionId,refund};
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
 const out={choice,contact:event.contact,name:event.name,kind:event.kind,place:event.place,placeName:w.geography?.places?.[event.place]?.name??null,dialogue:[]};
 if(choice==='listen'){const b=w.actors[event.contact];if(b?.alive&&b.regionId===a.regionId){rememberMeeting(w,id,b.id,'road encounter');
   // what they actually say: the same conversation voice as the streets and taverns, opened by their errand on the road
   const opener={'traveling merchant':'Prices are up on the roads. Buy where the harvest was good, sell where it failed.','wandering scholar':'I go from library to library. Every town keeps a different memory of the old crown.','roadside pilgrim':'I walk to the shrines. Pray with me a moment, if you have the time.','local storyteller':'Sit a moment and I will tell you how this place got its name.'}[event.kind];
   const region=w.regions?.[a.regionId],place=w.geography?.places?.[event.place];
   const lines=renderConversation({name:b.name,day:w.day,news:[]},{first:!a.conversations?.some(c=>c.other===b.id),trust:socialTrust(b,id),professions:Object.entries(b.professions??{}).filter(([,v])=>v?.active).map(([k])=>k),personality:b.personality??{},where:place?.type??'town',placeName:place?.name,weather:region?.weather?.condition??null,day:w.day,hostRank:a.rank??0,speakerRank:b.rank??0});out.dialogue=[lines[0],...(opener?[b.name+': '+opener]:[]),...lines.slice(1)];
   out.present=true;out.age=b.age;}
  else out.dialogue=[event.name+' has already gone on their way.'];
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
