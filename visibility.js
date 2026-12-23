import {regionCaravans} from './atlas-sight.js';
import {sightings} from './intelligence.js';
import {populationReport} from './population.js';
// Live sight is only where the viewer stands. Held lands elsewhere send dated reports instead (holdingReportTick
// below; Nicholas, 2026-12-20): they used to count as observed live.
export function observedRegions(w,id){const a=w.actors[id];return new Set([a.regionId]);}
export function publicRegion(r,seen){const {id,name,realm,owner,terrain}=r;return seen.has(id)?{id,name,realm,owner,terrain,unrest:r.unrest,loyalty:r.loyalty,market:r.market,fortification:r.fortification}:{id,name,realm,owner,terrain};}
export function visibleMap(w,id,map){const seen=observedRegions(w,id);const clean=p=>{if(!p||seen.has(p.region))return p;const {id,name,type,parent,region,x,y,terrain,kind,bounds}=p;return {id,name,type,parent,region,x,y,terrain,kind,bounds};};const activity=[];const pos=r=>w.geography?.places?.[r];for(const t of Object.values(w.routes??{})){if(t.status!=='traveling'||!seen.has(t.from)||!seen.has(t.to))continue;const a=pos(t.from),b=pos(t.to);if(!a||!b)continue;const f=Math.max(0,Math.min(1,1-(t.due-w.day)/3));activity.push({kind:t.mode==='sea'?'ship':'caravan',x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});}for(const [region] of Object.entries(w.sieges??{})){const p=pos(region);if(p&&seen.has(region))activity.push({kind:'siege',x:p.x,y:p.y});}for(const r of Object.values(w.regions)){const p=pos(r.id);if(p&&seen.has(r.id)&&r.weather?.condition&&r.weather.condition!=='clear')activity.push({kind:'weather',condition:r.weather.condition,x:p.x,y:p.y});}return {...map,activity,parent:clean(map.parent),places:map.places.map(clean),offices:map.offices.filter(o=>seen.has(o.region))};}

// Distant holdings report, they are not watched live (Nicholas, 2026-12-20). A player who holds a region but stands
// elsewhere sees its unrest, loyalty, market and fortification, and the armies and caravans there (atlas-sight.js),
// as last reported: from their own last visit, or from
// an active steward or regent on the spot, whose report travels for the same three days a remote order takes to
// reach them (governance.js). Only player-held regions keep reports; nothing here changes the region itself.
export const REPORT_DAYS=3;
const snapshot=(w,r,owner)=>({day:w.day,unrest:r.unrest,loyalty:r.loyalty,market:r.market?{...r.market}:r.market,fortification:r.fortification,armies:sightings(w,r.id),caravans:regionCaravans(w,r.id,[owner]),...(r.demography?{people:populationReport(w,r)}:{})});
export function holdingReportTick(w){
 for(const r of Object.values(w.regions??{})){
  const o=w.actors?.[r.owner];if(!o?.alive||!(o.kind==='player'||o.accountId))continue;
  const book=(w.holdingReports??={})[o.id]??={};let e=book[r.id];
  // The first report a house keeps is what it knew when reports began, so existing holdings are not blanked.
  if(!e||o.regionId===r.id&&!w.travel?.[o.id]){book[r.id]={report:snapshot(w,r,o.id)};continue;}
  const steward=Object.values(w.governance?.appointments??{}).some(x=>x.region===r.id&&x.ruler===o.id&&x.status==='active'&&['steward','regent'].includes(x.office??'steward')&&w.actors[x.advisor]?.alive&&w.actors[x.advisor].regionId===r.id);
  if(e.pending?.due<=w.day){e.report=e.pending.report;delete e.pending;}
  if(steward&&!e.pending)e.pending={due:w.day+REPORT_DAYS,report:snapshot(w,r,o.id)};
 }
}
// /state regions: public facts everywhere, live detail where the viewer is, last-reported detail for distant holdings.
export function regionsView(w,id){const seen=observedRegions(w,id),here=w.actors[id]?.regionId;return Object.values(w.regions).map(r=>{if(r.owner!==id||r.id===here)return publicRegion(r,seen);const {id:rid,name,realm,owner,terrain}=r,rep=w.holdingReports?.[id]?.[r.id]?.report;return rep?{id:rid,name,realm,owner,terrain,unrest:rep.unrest,loyalty:rep.loyalty,market:rep.market,fortification:rep.fortification,reportedDay:rep.day}:{id:rid,name,realm,owner,terrain,reportedDay:null};});}
