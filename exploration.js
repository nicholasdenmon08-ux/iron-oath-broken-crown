import {initializeGeography} from './geography.js';
import {draw} from './variation.js';
export function explorationMap(w,id){
 const a=w.actors[id];if(!a?.alive)throw Error('Living traveler required');
 const g=initializeGeography(w);
 for(const p of Object.values(g.places).filter(p=>p.type==='city'||p.type==='village')){
  for(const type of (p.type==='city'?['tavern','library']:['tavern'])){
   const key=p.id+'-'+type;
   g.places[key]??={id:key,name:p.name+' '+(type==='tavern'?'Inn':'Library'),type,parent:p.id,region:p.region,x:p.x,y:p.y,terrain:p.terrain,owner:null};
  }
 }
 w.exploration??={journeys:{},locations:{},encounters:{}};
 const e=w.exploration;
 const location=g.places[e.locations[id]]?.region===a.regionId?e.locations[id]:a.regionId;
 return {location,journey:e.journeys[id]??null,encounter:e.encounters[id]??null,places:Object.values(g.places).filter(p=>p.region===a.regionId&&['village','city','tavern','library','fortress','religious','fiefdom'].includes(p.type)),neighbors:w.regions[a.regionId].neighbors??[]};
}
export function personalTravel(w,id,destination){
 const view=explorationMap(w,id),a=w.actors[id],e=w.exploration,p=w.geography.places[destination],r=w.regions[a.regionId];
 if(!p||destination===view.location||view.journey||view.encounter||w.travel?.[id]||w.warLedger?.captives?.[id]||a.soldiers>0||Object.values(w.missions??{}).some(m=>m.status==='active'&&m.assignment?.actorId===id))throw Error('Travel unavailable');
 if(p.region!==a.regionId&&!(r.neighbors??[]).includes(p.region))throw Error('Destination is not adjacent');
 const days=Math.max(1,Math.ceil((p.region===a.regionId?1:3)*100/Math.max(1,r.weather?.travel??100)));
 if(a.food<days)throw Error('Insufficient provisions');
 a.food-=days;e.journeys[id]={destination,origin:a.regionId,due:w.day+days};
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
  if(roll<.65)e.encounters[id]={day:w.day,place:p.id,kind:options[Math.floor(roll/.65*options.length)]};
 }
}
export function resolveEncounter(w,id,choice){
 const a=w.actors[id],e=w.exploration,event=e?.encounters[id];
 if(!a?.alive||!event||!['listen','continue'].includes(choice))throw Error('No available encounter');
 if(choice==='listen'){a.insight=Math.min(100,(a.insight??50)+1);a.travelJournal??=[];a.travelJournal.push({...event,choice});if(a.travelJournal.length>100)a.travelJournal.shift();}
 delete e.encounters[id];
}
