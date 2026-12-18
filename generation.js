import {issue} from './engine.js';
// Caller supplies authoritative region conditions and a funded issuer.
export function generateRegionalMissions(world, regionId, issuerId) {
 const r=world.regions[regionId]; if(!r)throw Error('unknown region');
 const triggers=[['military-1',r.unrest>=65],['survival-5',r.foodDemand>0&&r.foodSupply<r.foodDemand*.65],['military-2',r.enemyStrength>0],['construction-1',r.infrastructure<40],['military-3',r.banditStrength>=20]];
 const created=[];
 for(const [templateId,trigger] of triggers){if(!trigger)continue;const id=`${regionId}:${templateId}:${Math.floor(world.day/7)}`;if(world.missions[id]||Object.values(world.missions).some(m=>m.regionId===regionId&&m.templateId===templateId&&['available','active'].includes(m.status)))continue;try{created.push(issue(world,{id,templateId,regionId,issuerId,obligation:'optional'}));}catch(e){if(e.message!=='issuer cannot fund reward')throw e;}}
 return created;
}
