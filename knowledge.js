// Age of Knowledge foundations: persistent manuscripts, authorship, copying, study, decay and loss,
// privacy-safe historical chronicles and the catalogue of the Grand Library of Nicholi De'mon.
// Renderer-independent and server-authoritative. All state lives under w.knowledge and is created
// lazily by an additive, idempotent migration (migrateKnowledge), so existing saves load unchanged.
// No player free text: titles are composed only from canonical vocabulary (fields, forms, region
// names, existing manuscript titles and canonical region cultures as languages).
import {draw} from './variation.js';
import {spendTurn,canSpendTurn,transferGold} from './integration.js';
import {hiddenHeirs} from './heir-privacy.js';
import {observedRegions} from './visibility.js';
import {registerTeachingField} from './mentorship.js';

export const FIELDS=Object.freeze({letters:'Letters',history:'History',theology:'Theology',law:'Law',medicine:'Medicine',herbalism:'Herbalism','natural-philosophy':'Natural Philosophy',astronomy:'Astronomy',agriculture:'Agriculture',engineering:'Engineering',commerce:'Commerce',navigation:'Navigation',geography:'Geography','military-science':'Military Science',arcana:'Arcana',languages:'Languages'});
export const FORMS=Object.freeze({
  primer:{label:'Primer',days:20},
  treatise:{label:'Treatise',days:30},
  compendium:{label:'Compendium',days:60,minRead:2},
  commentary:{label:'Commentary',days:15,source:true},
  translation:{label:'Translation',days:20,source:true},
  chronicle:{label:'Chronicle',days:25,field:'history'}
});
export const ACCESS=Object.freeze(['public','restricted','secret']);
// Small, documented costs paid to the regional treasury (materials: vellum, ink, binding).
export const COSTS=Object.freeze({research:2,copy:3,restore:2});
export const THRESHOLDS=Object.freeze({author:25,translate:30,scribe:30,literacy:20,coauthor:20,teachGap:10});
export const PROFESSION_FIELDS=Object.freeze({scholar:['history','law','natural-philosophy','letters','languages','astronomy'],clergy:['theology','letters','history'],physician:['medicine','herbalism'],farmer:['agriculture'],artisan:['engineering'],miner:['engineering'],merchant:['commerce','letters'],sailor:['navigation'],explorer:['geography','navigation'],soldier:['military-science'],swordsman:['military-science'],diplomat:['law','languages','letters'],household:['letters','history'],spy:['languages'],seer:['astronomy','arcana'],sorcerer:['arcana','letters'],witch:['herbalism','arcana']});
const LITERATE=new Set(['scholar','clergy','physician','diplomat','sorcerer','merchant','household','seer']);
const SCRIBES=new Set(['scholar','clergy']);
export const PUBLIC_CHRONICLE_TYPES=Object.freeze(['death','marriage','coming-of-age','food-shortage','food-recovery','sovereignty-changed','institution-threatened','manuscript-authored','manuscript-lost','library-acquisition']);
const PUBLIC_TYPES=new Set(PUBLIC_CHRONICLE_TYPES);
const LIBRARY='grand-library';
const DECAY={actor:.02,unattended:.05,library:.005,institution:.006,place:.008,siege:.05,closed:.1};
const NPC={startsPerWeek:3,copiesPerWeek:2,maxProjects:40,candidates:500,reindexDays:28,chronicleEvery:90,stallLimit:60};
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const round1=x=>Math.round(x*10)/10;
const adult=a=>!!a?.alive&&a.age>=18&&!a.provisionalAge;
const traveling=(w,id)=>!!(w.travel?.[id]||w.exploration?.journeys?.[id]);
const captive=(w,id)=>!!w.warLedger?.captives?.[id];
const mastery=c=>clamp(Math.floor((c?.xp??0)/2),0,100);
const roll=(secret,...parts)=>draw(secret||'iron-oath-knowledge',...parts);
const fnv=str=>{let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)/2**32;};

// ---------- state & migration ----------
export function migrateKnowledge(w){
  const s=w.knowledge??={};
  s.version??=1;s.serial??=0;s.copySerial??=0;s.projectSerial??=0;
  s.manuscripts??={};s.copies??={};s.projects??={};s.learning??={};
  s.regionLevels??={};s.institutionLevels??={};s.frontier??={};s.chronicleCursor??={};s.events??=[];
  s.library??={};s.library.acquisitions??=[];s.library.lossProcessed??=false;
  s.library.recoveredSeen??=w.institutions?.records?.[LIBRARY]?.recoveredManuscripts??0;
  s.npc??={};s.npc.candidates??=[];s.npc.indexedDay??=-1;
  s.lastDay??=-1;s.lastDecay??=w.day??0;s.dirty??=true;
  for(const m of Object.values(s.manuscripts)){m.authors??=[];m.copies??=[];m.provenance??=[];m.derivedFrom??=[];m.grants??=[];m.access??='public';m.status??='extant';m.anonymous??=false;}
  for(const c of Object.values(s.copies)){c.condition??=100;c.fidelity??=100;c.provenance??=[];}
  return s;
}
const state=migrateKnowledge;
function learner(w,id){const s=state(w);const l=s.learning[id]??={fields:{},read:{},reputation:0,authored:[]};l.fields??={};l.read??={};l.reputation??=0;l.authored??=[];return l;}
function log(w,type,detail){const s=state(w),e={day:w.day,type,...detail};s.events.push(e);if(s.events.length>500)s.events.shift();return e;}

// ---------- knowledge & literacy ----------
export function baseKnowledge(a,field){
  if(!a)return 0;let best=0;
  for(const [p,c] of Object.entries(a.professions??{})){if(!PROFESSION_FIELDS[p]?.includes(field))continue;const v=15+Math.floor(mastery(c)/2)+(c.level??0)*6;best=Math.max(best,c.active?v:Math.floor(v/2));}
  if(field==='letters'&&Object.entries(a.professions??{}).some(([p,c])=>c?.active&&LITERATE.has(p)))best=Math.max(best,25);
  if(a.ambition==='knowledge'&&a.age>=16){const v=18+Math.min(12,Math.floor(Math.max(0,a.age-18)/3));if(field==='letters')best=Math.max(best,25,v);else if(field==='history'||field==='natural-philosophy')best=Math.max(best,v);}
  return clamp(best,0,100);
}
export function knowledgeOf(w,id,field){const a=w.actors?.[id];if(!a)return 0;return clamp(Math.max(w.knowledge?.learning?.[id]?.fields?.[field]??0,baseKnowledge(a,field)),0,100);}
export const isLiterate=(w,id)=>knowledgeOf(w,id,'letters')>=THRESHOLDS.literacy;
const isScribe=(w,id)=>knowledgeOf(w,id,'letters')>=THRESHOLDS.scribe||Object.entries(w.actors[id]?.professions??{}).some(([p,c])=>c?.active&&SCRIBES.has(p));
function fieldMastery(a,field){let m=0;for(const [p,c] of Object.entries(a?.professions??{}))if(PROFESSION_FIELDS[p]?.includes(field))m=Math.max(m,mastery(c));return m;}
function learn(w,id,field,gain){const l=learner(w,id),before=knowledgeOf(w,id,field),after=round1(clamp(before+gain,0,100));l.fields[field]=Math.max(l.fields[field]??0,after);return after-before;}
export function languages(w){return [...new Set(Object.values(w.regions??{}).map(r=>r.culture).filter(x=>typeof x==='string'&&x))].sort();}
const languageOf=(w,regionId)=>w.regions?.[regionId]?.culture??'Common';

// ---------- venues & presence ----------
const religiousCache=new WeakMap();
function religiousPlaces(w,region){const g=w.geography?.places;if(!g)return [];let c=religiousCache.get(g);if(!c){c={};for(const p of Object.values(g))if(p.type==='religious')(c[p.region]??=[]).push(p.id);for(const k in c)c[k].sort();religiousCache.set(g,c);}return c[region]??[];}
export function resolveVenue(w,key){
  if(typeof key!=='string'||key==='self')return null;
  if(key===LIBRARY){const i=w.institutions?.records?.[LIBRARY];if(!i)return null;return {key,kind:'institution',id:i.id,region:i.region,placeId:null,label:i.name,open:!i.closed,library:true,researchSpeed:.5,qualityBonus:10,studyMult:1.5};}
  if(key.startsWith('institution:')){const i=w.institutions?.records?.[key.slice(12)];if(!i||i.canonicalLibrary||!i.property?.library)return null;return {key,kind:'institution',id:i.id,region:i.region,placeId:null,label:`Library of ${i.name}`,open:!i.closed,researchSpeed:.25,qualityBonus:5,studyMult:1.25};}
  if(key.startsWith('place:')){const p=w.geography?.places?.[key.slice(6)];if(!p||p.type!=='religious')return null;return {key,kind:'place',id:p.id,region:p.region,placeId:p.id,label:`Scriptorium of ${p.name}`,open:true,researchSpeed:.25,qualityBonus:5,studyMult:1.2};}
  return null;
}
const SETTLEMENTS=new Set(['city','village','fiefdom','fortress','religious']);
export function presentAt(w,id,v){const a=w.actors?.[id];if(!a||!v||a.regionId!==v.region)return false;const loc=w.exploration?.locations?.[id],lp=loc&&w.geography?.places?.[loc];if(v.placeId&&lp&&SETTLEMENTS.has(lp.type)&&lp.region===v.region&&loc!==v.placeId)return false;return true;}
export function copyRegion(w,c){if(c.holder.startsWith('actor:'))return w.actors?.[c.holder.slice(6)]?.regionId??null;return resolveVenue(w,c.holder)?.region??null;}
function physicalAccess(w,id,c){if(c.holder==='actor:'+id)return true;const v=resolveVenue(w,c.holder);return !!(v&&v.open&&presentAt(w,id,v));}

// ---------- access ----------
const isAuthor=(m,id)=>m.authors.includes(id);
function affiliated(w,instId,id){const i=w.institutions?.records?.[instId];if(!i)return false;return !!(i.members?.[id]||i.politics?.alumni?.[id]||i.politics?.patrons?.[id]||i.keeper===id||i.leader===id);}
function holderAffiliated(w,holder,id){if(holder==='actor:'+id)return true;if(holder===LIBRARY)return affiliated(w,LIBRARY,id);if(holder.startsWith('institution:'))return affiliated(w,holder.slice(12),id);if(holder.startsWith('place:')){const a=w.actors[id],p=w.geography?.places?.[holder.slice(6)];return !!(a?.professions?.clergy?.active&&p&&a.regionId===p.region);}return false;}
const liveCopies=(w,m)=>m.copies.map(c=>w.knowledge.copies[c]).filter(c=>c&&!c.destroyed);
export function canKnowExists(w,viewer,m){if(m.access!=='secret')return true;if(!viewer)return false;return isAuthor(m,viewer)||m.grants.includes(viewer)||liveCopies(w,m).some(c=>c.holder==='actor:'+viewer);}
export function canRead(w,viewer,m,copy){
  const a=w.actors?.[viewer];if(!a||!m)return false;
  if(isAuthor(m,viewer)||m.grants.includes(viewer))return true;
  if(m.access==='public')return true;
  if(!adult(a))return false;
  if(m.access==='restricted')return copy?holderAffiliated(w,copy.holder,viewer):liveCopies(w,m).some(c=>holderAffiliated(w,c.holder,viewer));
  return copy?copy.holder==='actor:'+viewer:liveCopies(w,m).some(c=>c.holder==='actor:'+viewer);
}

// ---------- chronicle privacy ----------
function subjectPublic(w,id,hidden){
  const a=w.actors?.[id];if(!a||hidden.has(id))return false;
  if(a.concealed||a.hidden||a.incognito||a.disguised||a.secretIdentity)return false;
  if(!(a.age>=18)||a.provisionalAge)return false; // minors' details are never chronicled
  if(a.kind==='player'&&a.shareLifeNews!==true)return false; // players opt in to life news
  return a.kind==='npc'||a.kind==='player';
}
// Redacts a list of raw events into public chronicle entries. viewerId is accepted for API symmetry but
// chronicles are public documents: they are always redacted as for an anonymous reader (viewer null),
// so a guardian never leaks a protected heir by writing or reading a chronicle.
export function redactChronicle(w,events){
  const hidden=hiddenHeirs(w,null),out=[];
  for(const e of events??[]){
    if(!e||!PUBLIC_TYPES.has(e.type)||!Number.isFinite(e.day))continue;
    const entry={day:e.day,type:e.type};
    if(e.region&&w.regions?.[e.region])entry.region=e.region;
    if(e.type==='manuscript-authored'||e.type==='manuscript-lost'||e.type==='library-acquisition'){
      const m=w.knowledge?.manuscripts?.[e.manuscript];if(!m||m.access==='secret')continue;
      entry.manuscript=m.id;entry.title=m.title;
      if(e.type==='manuscript-authored'&&!m.anonymous){const names=m.authors.filter(x=>subjectPublic(w,x,hidden));if(names.length===m.authors.length)entry.authors=names.map(x=>({id:x,name:w.actors[x].name}));}
      out.push(entry);continue;
    }
    if(e.actor!=null){if(!subjectPublic(w,e.actor,hidden))continue;entry.actor=e.actor;entry.name=w.actors[e.actor].name;}
    const related=(e.related??[]).filter(x=>typeof x==='string');
    if(e.type==='marriage'&&related.some(x=>!subjectPublic(w,x,hidden)))continue; // never half-reveal a private union
    if(e.actor!=null||related.length)entry.related=related.filter(x=>subjectPublic(w,x,hidden)).map(x=>({id:x,name:w.actors[x].name}));
    out.push(entry);
  }
  return out;
}
function compileChronicle(w,region,from,to){
  const raw=[];
  for(const e of w.chronicles?.events??[])if(e.day>=from&&e.day<=to&&w.actors?.[e.actor]?.regionId===region)raw.push({...e,region});
  const arch=w.integration?.archive??[];
  for(let i=arch.length-1;i>=0;i--){const e=arch[i];if(e.day<from)break;if(e.day<=to&&e.region===region)raw.push({day:e.day,type:e.type,region});}
  for(const e of w.knowledge?.events??[])if(e.day>=from&&e.day<=to&&e.region===region)raw.push(e);
  raw.sort((a,b)=>a.day-b.day||String(a.type).localeCompare(String(b.type)));
  const entries=redactChronicle(w,raw);
  return {entries:entries.slice(0,200),truncated:Math.max(0,entries.length-200)};
}

// ---------- titles (canonical vocabulary only) ----------
const ROMAN=['','',' II',' III',' IV',' V',' VI',' VII',' VIII',' IX',' X'];
function rootTitle(w,m){let x=m,guard=0;while(x&&(x.form==='commentary'||x.form==='translation')&&x.derivedFrom[0]&&guard++<20)x=w.knowledge.manuscripts[x.derivedFrom[0]];return x?.title??m.title;}
function composeTitle(w,p,src){
  const f=FIELDS[p.field];let t;
  const place=w.regions?.[p.region]?.name??'the Realm';
  if(p.form==='primer')t=`The ${place} Primer of ${f}`;
  else if(p.form==='treatise')t=`The ${place} Treatise on ${f}`;
  else if(p.form==='compendium')t=`The ${place} Compendium of ${f}`;
  else if(p.form==='commentary')t=`Commentary upon ${rootTitle(w,src)}`;
  else if(p.form==='translation')t=`${rootTitle(w,src)}, rendered in the ${p.language} tongue`;
  else t=`Chronicle of ${place}, Days ${p.chronicleFrom} to ${w.day}`;
  t=t.slice(0,140);
  const n=Object.values(w.knowledge.manuscripts).filter(m=>m.baseTitle===t).length+1;
  return {baseTitle:t,title:t+(ROMAN[n]??` (${n})`)};
}

// ---------- projects ----------
const activeProject=(w,id)=>Object.values(state(w).projects).find(p=>p.status==='active'&&(p.actor===id||p.coauthors?.includes(id)));
function payMaterials(w,id,amount,reason){const a=w.actors[id];if(!(a.gold>=amount))throw Error(`Requires ${amount} gold for ${reason}`);transferGold(w,'actor:'+id,'region:'+a.regionId,amount,reason);}
function requireAvailable(w,id){const a=w.actors?.[id];if(!a?.alive)throw Error('Character unavailable');if(captive(w,id))throw Error('Captives cannot pursue scholarship');if(traveling(w,id))throw Error('Finish travelling before scholarly work');return a;}
function requireAdult(a){if(!adult(a))throw Error('Only adults may undertake this scholarly work');}
function getCopy(w,id){const c=state(w).copies[id];if(!c||c.destroyed)throw Error('Manuscript copy not found');return c;}

function validateResearch(w,id,b){
  const a=requireAvailable(w,id);requireAdult(a);
  if(!isLiterate(w,id))throw Error('Authorship requires literacy');
  if(activeProject(w,id))throw Error('Already engaged in a scholarly project');
  const form=FORMS[b.form];if(!form)throw Error('Unknown manuscript form');
  const field=form.field??b.field;
  let src=null,srcCopy=null,language=languageOf(w,a.regionId);
  if(form.source){srcCopy=getCopy(w,b.source);src=state(w).manuscripts[srcCopy.manuscript];if(!physicalAccess(w,id,srcCopy))throw Error('You must be with the source manuscript');if(!canRead(w,id,src,srcCopy))throw Error('The source manuscript is restricted');}
  const f=form.source?src.field:field;
  if(!Object.hasOwn(FIELDS,f))throw Error('Unknown field of knowledge');
  if(b.form==='translation'){if(!languages(w).includes(b.language)||b.language===src.language)throw Error('Choose a different canonical language');if(knowledgeOf(w,id,'languages')<THRESHOLDS.translate)throw Error('Translation requires greater command of languages');language=b.language;}
  else if(knowledgeOf(w,id,f)<THRESHOLDS.author)throw Error(`Authorship requires greater knowledge of ${FIELDS[f]}`);
  if(form.minRead){const read=Object.keys(learner(w,id).read).filter(m=>state(w).manuscripts[m]?.field===f).length;if(read<form.minRead)throw Error(`A compendium requires study of ${form.minRead} works in the field`);}
  let venue=null;if(b.venue&&b.venue!=='self'){venue=resolveVenue(w,b.venue);if(!venue)throw Error('Unknown library or scriptorium');if(!venue.open)throw Error(`${venue.label} is closed`);if(!presentAt(w,id,venue))throw Error(`You must be present at ${venue.label}`);}
  const access=b.access??'public';if(!ACCESS.includes(access))throw Error('Invalid access level');
  if(b.deposit&&(!venue||access==='secret'))throw Error('Only non-secret works written at a library may be deposited');
  if(!(a.gold>=COSTS.research))throw Error(`Requires ${COSTS.research} gold for writing materials`);
  return {a,form,field:f,src,srcCopy,language,venue,access};
}
function startResearch(w,id,b,v){
  const s=state(w);payMaterials(w,id,COSTS.research,'writing materials');
  const key='proj-'+(++s.projectSerial);
  s.projects[key]={id:key,kind:'author',status:'active',actor:id,coauthors:[],field:v.field,form:b.form,source:v.srcCopy?.id??null,sourceManuscript:v.src?.id??null,language:v.language,venue:v.venue?.key??null,region:v.a.regionId,started:w.day,progress:0,required:v.form.days,stalled:0,access:v.access,anonymous:b.anonymous===true,open:b.open===true,deposit:b.deposit===true,chronicleFrom:b.form==='chronicle'?Math.max(0,(s.chronicleCursor[v.a.regionId]??w.day-365)+1,w.day-365):null,worked:{}};
  return s.projects[key];
}
function startCopy(w,id,b,{charge=true,payer=null,courier=false}={}){
  const s=state(w),a=requireAvailable(w,id);requireAdult(a);
  if(!isScribe(w,id))throw Error('Copying requires a trained scribe');
  if(activeProject(w,id))throw Error('Already engaged in a scholarly project');
  const c=getCopy(w,b.copy),m=s.manuscripts[c.manuscript];
  if(!physicalAccess(w,id,c))throw Error('You must be with the manuscript to copy it');
  if(!canRead(w,id,m,c))throw Error('This manuscript is restricted');
  if(m.access==='secret'&&!isAuthor(m,id))throw Error('Only its authors may copy a secret manuscript');
  let dest='actor:'+id;
  if(b.destination==='venue'||b.destination===LIBRARY){
    const target=b.destination===LIBRARY?LIBRARY:c.holder;const v=resolveVenue(w,target);
    if(!v||!v.open||!(presentAt(w,id,v)||courier&&v.key===LIBRARY))throw Error('The copy can only be shelved where you are present');
    if(m.access==='secret')throw Error('Secret works are never shelved');dest=v.key;
  }
  if(charge){if(payer)transferGold(w,payer,'region:'+a.regionId,COSTS.copy,'copying materials');else payMaterials(w,id,COSTS.copy,'copying materials');}
  const key='proj-'+(++s.projectSerial);
  s.projects[key]={id:key,kind:'copy',status:'active',actor:id,coauthors:[],field:m.field,form:m.form,source:c.id,sourceManuscript:m.id,destination:dest,region:a.regionId,venue:c.holder.startsWith('actor:')?null:c.holder,started:w.day,progress:0,required:Math.max(5,Math.round(FORMS[m.form].days/3))+(courier&&dest===LIBRARY&&a.regionId!==resolveVenue(w,LIBRARY).region?5:0),stalled:0,worked:{},commission:b.commission??null,courier:courier&&dest===LIBRARY};
  return s.projects[key];
}
function newCopy(w,m,holder,scribe,{autograph=false,fidelity=100}={}){
  const s=state(w),id='cp-'+(++s.copySerial);
  s.copies[id]={id,manuscript:m.id,holder,made:w.day,scribe,autograph,condition:100,fidelity:clamp(Math.round(fidelity),40,100),provenance:[{day:w.day,event:autograph?'written':'copied',holder}]};
  m.copies.push(id);if(m.status==='lost'){m.status='extant';delete m.lostDay;}
  if(holder===LIBRARY)acquire(w,s.copies[id],autograph?'deposit':'copy',scribe);
  s.dirty=true;return s.copies[id];
}
function acquire(w,c,via,by){const s=state(w),m=s.manuscripts[c.manuscript],L=s.library;L.acquisitions.push({day:w.day,copy:c.id,manuscript:m.id,via,by:by??null,keeper:'rowan'});if(L.acquisitions.length>500)L.acquisitions.shift();m.provenance.push({day:w.day,event:'acquired',holder:LIBRARY,copy:c.id,via});trimProv(m);const i=w.institutions?.records?.[LIBRARY];log(w,'library-acquisition',{manuscript:m.id,copy:c.id,region:i?.region});}
const trimProv=m=>{if(m.provenance.length>60)m.provenance.splice(1,m.provenance.length-60);};

function completeAuthor(w,p,secret){
  const s=state(w),a=w.actors[p.actor],v=resolveVenue(w,p.venue);
  const src=p.sourceManuscript?s.manuscripts[p.sourceManuscript]:null;
  const K=knowledgeOf(w,p.actor,p.field),read=Object.keys(learner(w,p.actor).read).filter(x=>s.manuscripts[x]?.field===p.field).length;
  const jitter=Math.floor(roll(secret,'quality',p.id)*11)-5;
  let q=K*.55+fieldMastery(a,p.field)*.15+(v?.qualityBonus??0)+Math.min(5,read)*2+p.coauthors.length*3+jitter;
  if(src)q+=src.quality*(p.form==='commentary'?.2:.1);
  if(p.form==='translation')q=Math.min(src.quality,knowledgeOf(w,p.actor,'languages')*.6+src.quality*.5+jitter);
  const quality=clamp(Math.round(q),1,100);
  const {title,baseTitle}=composeTitle(w,p,src);
  const id='ms-'+(++s.serial);
  const m=s.manuscripts[id]={id,title,baseTitle,field:p.field,form:p.form,authors:[p.actor,...p.coauthors],anonymous:p.anonymous,day:w.day,started:p.started,language:p.language,quality,access:p.access,status:'extant',copies:[],derivedFrom:src?[src.id]:[],provenance:[{day:w.day,event:'authored',actor:p.actor,venue:p.venue}],grants:[],region:p.region,venue:p.venue};
  if(p.form==='chronicle'){const c=compileChronicle(w,p.region,p.chronicleFrom,w.day);m.entries=c.entries;m.truncated=c.truncated;m.covers={from:p.chronicleFrom,to:w.day,region:p.region};s.chronicleCursor[p.region]=w.day;}
  const holder=p.deposit&&v&&v.open&&p.access!=='secret'?v.key:'actor:'+p.actor;
  newCopy(w,m,holder,p.actor,{autograph:true});
  learner(w,p.actor).reputation=round1(learner(w,p.actor).reputation+quality/10);learner(w,p.actor).authored.push(id);
  for(const c of p.coauthors){const l=learner(w,c);l.reputation=round1(l.reputation+quality/20);l.authored.push(id);}
  for(const x of [p.actor,...p.coauthors])learn(w,x,p.field,2);
  if(src)for(const x of src.authors)if(w.knowledge.learning[x]||w.actors[x]){const l=learner(w,x);l.reputation=round1(l.reputation+1);}
  s.frontier[p.field]=Math.max(s.frontier[p.field]??0,quality);
  if(p.access!=='secret')log(w,'manuscript-authored',{manuscript:id,region:p.region});
  p.status='completed';p.result=id;s.dirty=true;return m;
}
function completeCopy(w,p){
  const s=state(w),src=s.copies[p.source],m=s.manuscripts[p.sourceManuscript];
  if(!src||src.destroyed){p.status='abandoned';p.reason='source lost';return null;}
  const fid=Math.min(src.fidelity,70+knowledgeOf(w,p.actor,'letters')*.3);
  let dest=p.destination;const dv=resolveVenue(w,dest);if(!dest.startsWith('actor:')&&(!dv||!dv.open))dest='actor:'+p.actor;
  const c=newCopy(w,m,dest,p.actor,{fidelity:fid});
  m.provenance.push({day:w.day,event:'copied',copy:c.id,scribe:p.actor});trimProv(m);
  for(const x of m.authors)if(w.actors[x]){const l=learner(w,x);l.reputation=round1(l.reputation+.2);}
  learn(w,p.actor,'letters',.5);p.status='completed';p.result=c.id;return c;
}
function speed(w,p){const v=resolveVenue(w,p.venue);if(p.kind==='copy')return 1+knowledgeOf(w,p.actor,'letters')/200+(v?.researchSpeed??0)/2;const present=p.coauthors.filter(x=>w.actors[x]?.alive&&w.actors[x].regionId===w.actors[p.actor].regionId).length;return .75+knowledgeOf(w,p.actor,p.field)/200+(v?.researchSpeed??0)+present*.15;}
function canWork(w,p){const a=w.actors[p.actor];if(!a?.alive||captive(w,p.actor)||traveling(w,p.actor))return false;if(p.venue){const v=resolveVenue(w,p.venue);if(!v||!v.open||!presentAt(w,p.actor,v))return false;}if(p.kind==='copy'){const c=w.knowledge.copies[p.source];if(!c||c.destroyed)return false;if(c.holder.startsWith('actor:')&&c.holder!=='actor:'+p.actor)return false;}return true;}
function advanceProject(w,p,secret,amount){p.progress=round1(p.progress+amount);if(p.progress>=p.required)return p.kind==='copy'?completeCopy(w,p):completeAuthor(w,p,secret);return null;}

// ---------- player / server actions ----------
export function knowledgeAction(w,id,b={},secret){
  const s=state(w);
  switch(b?.action){
    case 'research':{const v=validateResearch(w,id,b);spendTurn(w,id,'scholarly research');const p=startResearch(w,id,b,v);return {project:projectSummary(w,id,p)};}
    case 'work':{requireAvailable(w,id);const p=activeProject(w,id);if(!p)throw Error('No scholarly project in progress');if(p.worked[id]===w.day)throw Error('You have already worked on this today');if(!canWork(w,p))throw Error('The project cannot progress here');spendTurn(w,id,'scholarly work');p.worked[id]=w.day;const r=advanceProject(w,p,secret,1);return {project:projectSummary(w,id,p),completed:r?.id??null};}
    case 'join':{const a=requireAvailable(w,id);requireAdult(a);const p=s.projects[b.project];if(!p||p.status!=='active'||p.kind!=='author'||!p.open)throw Error('That project is not open to collaborators');if(activeProject(w,id))throw Error('Already engaged in a scholarly project');if(w.actors[p.actor]?.regionId!==a.regionId)throw Error('You must be with the lead author');if(p.coauthors.length>=2)throw Error('The project already has two co-authors');if(!isLiterate(w,id)||knowledgeOf(w,id,p.field)<THRESHOLDS.coauthor)throw Error(`Co-authorship requires knowledge of ${FIELDS[p.field]}`);p.coauthors.push(id);return {project:projectSummary(w,id,p)};}
    case 'abandon':{const p=activeProject(w,id);if(!p)throw Error('No scholarly project in progress');if(p.actor===id){p.status='abandoned';p.reason='abandoned by author';}else p.coauthors=p.coauthors.filter(x=>x!==id);return {abandoned:p.id};}
    case 'study':return studyManuscript(w,id,b.copy,{turn:true});
    case 'copy':{if(!canSpendTurn(w,id))throw Error('No activity turns remaining today');const p=startCopy(w,id,b);spendTurn(w,id,'copying a manuscript');return {project:projectSummary(w,id,p)};}
    case 'restore':{const a=requireAvailable(w,id);requireAdult(a);const c=getCopy(w,b.copy),m=s.manuscripts[c.manuscript];if(!isScribe(w,id))throw Error('Restoration requires a trained scribe');if(!physicalAccess(w,id,c))throw Error('You must be with the manuscript');if(!canRead(w,id,m,c))throw Error('This manuscript is restricted');if(c.condition>=100)throw Error('The manuscript needs no restoration');if(!(a.gold>=COSTS.restore))throw Error(`Requires ${COSTS.restore} gold for restoration`);spendTurn(w,id,'manuscript restoration');payMaterials(w,id,COSTS.restore,'restoration materials');c.condition=Math.min(100,round1(c.condition+20));c.provenance.push({day:w.day,event:'restored',scribe:id});if(c.provenance.length>40)c.provenance.splice(1,1);return {copy:c.id,condition:conditionBand(c.condition)};}
    case 'donate':{const a=requireAvailable(w,id);requireAdult(a);const c=getCopy(w,b.copy),m=s.manuscripts[c.manuscript];if(c.holder!=='actor:'+id)throw Error('You can only donate a copy you hold');if(m.access==='secret')throw Error('Secret works are never shelved');const v=resolveVenue(w,b.to);if(!v||!v.open)throw Error('Unknown or closed library');if(!presentAt(w,id,v))throw Error(`You must be present at ${v.label}`);c.holder=v.key;c.provenance.push({day:w.day,event:'donated',from:id,holder:v.key});m.provenance.push({day:w.day,event:'transferred',copy:c.id,from:id,holder:v.key});trimProv(m);if(v.key===LIBRARY)acquire(w,c,'donation',id);s.dirty=true;return {copy:c.id,holder:v.key};}
    case 'grant':{const m=s.manuscripts[b.manuscript];if(!m||!canKnowExists(w,id,m))throw Error('Manuscript not found');if(!isAuthor(m,id))throw Error('Only an author may grant access');if(m.access==='public')throw Error('Public works need no grant');const o=w.actors[b.other];if(!adult(o)||o.id===id)throw Error('Access may be granted only to another adult');if(m.grants.length>=50)throw Error('Too many readers granted');if(!m.grants.includes(o.id))m.grants.push(o.id);return {manuscript:m.id,grants:m.grants.length};}
    case 'setAccess':{const m=s.manuscripts[b.manuscript];if(!m||!canKnowExists(w,id,m))throw Error('Manuscript not found');if(m.authors[0]!==id)throw Error('Only the lead author may change access');if(!ACCESS.includes(b.level))throw Error('Invalid access level');if(b.level==='secret'&&liveCopies(w,m).some(c=>!c.holder.startsWith('actor:')))throw Error('A shelved work cannot be made secret');m.access=b.level;s.dirty=true;return {manuscript:m.id,access:m.access};}
    default:throw Error('Unknown scholarly action');
  }
}
export function studyManuscript(w,id,copyId,{turn=false}={}){
  const a=requireAvailable(w,id),c=getCopy(w,copyId),m=state(w).manuscripts[c.manuscript],l=learner(w,id);
  if(!physicalAccess(w,id,c))throw Error('You must be with the manuscript to study it');
  if(!canRead(w,id,m,c))throw Error(adult(a)?'This manuscript is restricted':'This manuscript is not available to young readers');
  if(m.form!=='primer'&&!isLiterate(w,id))throw Error('Study of this work requires literacy; begin with a primer');
  if(l.lastStudy===w.day)throw Error('You have already studied today');
  if(turn)spendTurn(w,id,'study');
  const v=resolveVenue(w,c.holder),sessions=l.read[m.id]??0,current=knowledgeOf(w,id,m.field);
  const foreign=m.language!==languageOf(w,a.regionId)?(knowledgeOf(w,id,'languages')>=THRESHOLDS.translate?.8:.3):1;
  const ceiling=m.quality*c.fidelity/100;
  let gain=ceiling>current?Math.max(.2,(ceiling-current)*.08)*(v?.studyMult??1)*foreign/(1+sessions*.25):0;
  gain=learn(w,id,m.field,Math.min(5,gain));
  if(m.form==='primer'&&knowledgeOf(w,id,'letters')<30)learn(w,id,'letters',1);
  l.read[m.id]=sessions+1;l.lastStudy=w.day;
  return {manuscript:m.id,field:m.field,gain:round1(gain),knowledge:knowledgeOf(w,id,m.field)};
}
// Mentorship hook (owned by the professions/mentorship system): an adult mentor teaches a student who is
// with them. Mechanical only (no free text); at most once per student, field and day. Returns the gain.
export function teachKnowledge(w,mentorId,studentId,field){
  if(!Object.hasOwn(FIELDS,field))throw Error('Unknown field of knowledge');
  const m=requireAvailable(w,mentorId),st=requireAvailable(w,studentId);requireAdult(m);
  if(mentorId===studentId)throw Error('A mentor cannot teach themselves');
  if(m.regionId!==st.regionId)throw Error('Mentor and student must be together');
  const mk=knowledgeOf(w,mentorId,field),sk=knowledgeOf(w,studentId,field);
  if(mk-sk<THRESHOLDS.teachGap)throw Error('The mentor has nothing further to teach in this field');
  const l=learner(w,studentId);l.taught??={};if(l.taught[field]===w.day)throw Error('Already taught in this field today');
  l.taught[field]=w.day;const gain=learn(w,studentId,field,clamp((mk-sk)*.06,.5,4));
  return {field,gain:round1(gain),knowledge:knowledgeOf(w,studentId,field)};
}
// Every field of knowledge is a mentorship teaching field: mentorship.teach(w,mentor,student,field) checks the
// active bond, adulthood, captivity, co-location, the per-pair daily limit and the level gap, then delegates here.
// teachKnowledge keeps its own rules (availability, per-student daily limit, gain curve); its refusals come back
// from teach() as {ok:false}. Field names never collide with profession names (asserted by registerTeachingField).
for(const field of Object.keys(FIELDS))registerTeachingField(field,{level:(w,a)=>knowledgeOf(w,a.id,field),apply:(w,a,amount,meta)=>teachKnowledge(w,meta.mentorId,a.id,field).gain});

// ---------- daily tick ----------
export function knowledgeTick(w,secret){
  const s=state(w);if(s.lastDay===w.day)return;s.lastDay=w.day;
  for(const p of Object.values(s.projects)){
    if(p.status!=='active')continue;
    const a=w.actors[p.actor];if(!a?.alive){p.status='abandoned';p.reason='author died';continue;}
    p.coauthors=p.coauthors.filter(x=>w.actors[x]?.alive);
    if(!canWork(w,p)){if(++p.stalled>NPC.stallLimit){p.status='abandoned';p.reason='stalled';}continue;}
    advanceProject(w,p,secret,speed(w,p));
  }
  pruneProjects(s,w);
  libraryFate(w,s);
  if(w.day-s.lastDecay>=30)decay(w,s);
  if(w.day%7===0)npcAutonomy(w,s,secret);
  if(s.dirty)recomputeLevels(w,s);
}
function pruneProjects(s,w){for(const [k,p] of Object.entries(s.projects))if(p.status!=='active'&&w.day-(p.started??0)>400)delete s.projects[k];}
function libraryFate(w,s){
  const i=w.institutions?.records?.[LIBRARY],L=s.library;if(!i)return;
  if(i.archiveLost&&!L.lossProcessed){L.lossProcessed=true;for(const c of Object.values(s.copies))if(!c.destroyed&&c.holder===LIBRARY){c.condition=round1(c.condition-70);c.provenance.push({day:w.day,event:'library destroyed'});}markDestroyed(w,s);}
  if(!i.archiveLost&&L.lossProcessed)L.lossProcessed=false;
  const rec=i.recoveredManuscripts??0;
  while(L.recoveredSeen<rec){L.recoveredSeen++;const c=Object.values(s.copies).filter(c=>c.destroyed&&c.holder===LIBRARY).sort((x,y)=>s.manuscripts[y.manuscript].quality-s.manuscripts[x.manuscript].quality||x.id.localeCompare(y.id))[0];if(!c)continue;delete c.destroyed;c.condition=20;c.provenance.push({day:w.day,event:'recovered'});const m=s.manuscripts[c.manuscript];if(m.status==='lost'){m.status='extant';delete m.lostDay;}m.provenance.push({day:w.day,event:'recovered',copy:c.id});trimProv(m);s.dirty=true;}
}
function decay(w,s){
  const days=w.day-s.lastDecay;s.lastDecay=w.day;
  const lib=w.institutions?.records?.[LIBRARY];
  for(const c of Object.values(s.copies)){
    if(c.destroyed)continue;let rate;
    if(c.holder.startsWith('actor:')){const h=w.actors[c.holder.slice(6)];if(h?.alive)rate=DECAY.actor;else{const heir=h?.spouse&&w.actors[h.spouse]?.alive?h.spouse:null;const region=h?.regionId;if(heir){c.holder='actor:'+heir;c.provenance.push({day:w.day,event:'inherited',holder:c.holder});}else if(lib&&!lib.closed&&region===lib.region&&s.manuscripts[c.manuscript].access!=='secret'){c.holder=LIBRARY;c.provenance.push({day:w.day,event:'bequeathed',holder:LIBRARY});acquire(w,c,'bequest',h?.id);}rate=c.holder.startsWith('actor:')&&!w.actors[c.holder.slice(6)]?.alive?DECAY.unattended:DECAY.actor;s.dirty=true;}}
    else if(c.holder===LIBRARY)rate=lib?.closed?DECAY.closed:DECAY.library;
    else if(c.holder.startsWith('institution:'))rate=w.institutions?.records?.[c.holder.slice(12)]?.closed?DECAY.closed:DECAY.institution;
    else rate=DECAY.place;
    const r=copyRegion(w,c);if(r&&w.sieges?.[r])rate+=DECAY.siege;
    c.condition=round1(c.condition-rate*days);
  }
  markDestroyed(w,s);
}
function markDestroyed(w,s){
  for(const c of Object.values(s.copies)){if(c.destroyed||c.condition>0)continue;c.condition=0;c.destroyed=w.day;s.dirty=true;
    const m=s.manuscripts[c.manuscript];if(m.status==='extant'&&!liveCopies(w,m).length){m.status='lost';m.lostDay=w.day;m.provenance.push({day:w.day,event:'lost'});trimProv(m);if(m.access!=='secret')log(w,'manuscript-lost',{manuscript:m.id,region:m.region});}}
}
function recomputeLevels(w,s){
  const reg={},inst={};
  for(const c of Object.values(s.copies)){if(c.destroyed)continue;const m=s.manuscripts[c.manuscript];if(m.access==='secret')continue;const v=Math.round(m.quality*c.fidelity/100),r=copyRegion(w,c);
    if(r){(reg[r]??={});reg[r][m.field]=Math.max(reg[r][m.field]??0,v);}
    if(!c.holder.startsWith('actor:')){(inst[c.holder]??={});inst[c.holder][m.field]=Math.max(inst[c.holder][m.field]??0,v);}}
  for(const [r,fs] of Object.entries(reg))for(const [f,v] of Object.entries(fs))if(v>(s.regionLevels[r]?.[f]??0))log(w,'field-advanced',{region:r,field:f,level:v});
  s.regionLevels=reg;s.institutionLevels=inst;s.dirty=false;
}

// ---------- NPC autonomy ----------
function npcEligible(w,a){return a?.kind==='npc'&&adult(a)&&!a.accountId&&a.id!=='rowan'&&!captive(w,a.id)&&!traveling(w,a.id);}
function bestField(w,id){let best=null,v=0;for(const f of Object.keys(FIELDS)){if(f==='letters'||f==='languages')continue;const k=knowledgeOf(w,id,f);if(k>v){v=k;best=f;}}return [best,v];}
function reindex(w,s,secret){
  const ids=[];for(const id in w.actors){const a=w.actors[id];if(a?.kind==='npc'&&npcEligible(w,a)&&isLiterate(w,id)&&bestField(w,id)[1]>=THRESHOLDS.author)ids.push(id);}
  const epoch=Math.floor(w.day/NPC.reindexDays);
  const salt=`${secret||'iron-oath-knowledge'}|${epoch}|`;s.npc.candidates=ids.map(id=>[fnv(salt+id),id]).sort((x,y)=>x[0]-y[0]||x[1].localeCompare(y[1])).slice(0,NPC.candidates).map(x=>x[1]).sort();
  s.npc.indexedDay=w.day;
}
function npcAutonomy(w,s,secret){
  if(s.npc.indexedDay<0||w.day-s.npc.indexedDay>=NPC.reindexDays)reindex(w,s,secret);
  const cands=s.npc.candidates;if(!cands.length)return;
  const active=Object.values(s.projects).filter(p=>p.status==='active'&&w.actors[p.actor]?.kind==='npc').length;
  const lib=resolveVenue(w,LIBRARY);
  // authorship
  const starts=Math.min(NPC.startsPerWeek,Math.ceil(cands.length/150),NPC.maxProjects-active);
  for(let k=0;k<starts;k++){
    if(roll(secret,'author-go',w.day,k)>=.5)continue;
    const id=cands[Math.floor(roll(secret,'author',w.day,k)*cands.length)],a=w.actors[id];
    if(!npcEligible(w,a)||!(a.gold>=20)||activeProject(w,id))continue;
    const [field]=bestField(w,id);if(!field)continue;
    const r=roll(secret,'form',w.day,id);
    let b={form:r<.6?'treatise':'primer',field,access:'public'};
    const cursor=s.chronicleCursor[a.regionId]??-Infinity;
    if(knowledgeOf(w,id,'history')>=THRESHOLDS.author&&w.day-cursor>=NPC.chronicleEvery&&r<.35)b={form:'chronicle',access:'public'};
    else if(r>=.85){const src=Object.values(s.copies).find(c=>!c.destroyed&&!c.holder.startsWith('actor:')&&s.manuscripts[c.manuscript].field===field&&s.manuscripts[c.manuscript].access==='public'&&s.manuscripts[c.manuscript].form!=='commentary'&&physicalAccess(w,id,c));if(src)b={form:'commentary',source:src.id,access:'public'};}
    if(lib?.open&&presentAt(w,id,lib)&&roll(secret,'venue',w.day,id)<.6)b={...b,venue:LIBRARY,deposit:roll(secret,'deposit',w.day,id)<.5};
    else{const rp=religiousPlaces(w,a.regionId);if(rp.length&&roll(secret,'venue',w.day,id)<.3)b={...b,venue:'place:'+rp[Math.floor(roll(secret,'place',w.day,id)*rp.length)]};}
    try{const v=validateResearch(w,id,b);startResearch(w,id,b,v);}catch{}
  }
  // copying: endangered public works first; the Grand Library (Rowan's oath) prefers works it lacks
  const endangered=Object.values(s.manuscripts).filter(m=>m.status==='extant'&&m.access==='public').map(m=>{const cs=liveCopies(w,m);return {m,cs,n:cs.length,min:Math.min(...cs.map(c=>c.condition)),lib:cs.some(c=>c.holder===LIBRARY)};}).map(x=>({...x,need:x.n<3||x.min<40})).filter(x=>x.need||!x.lib).sort((x,y)=>x.n-y.n||x.min-y.min||x.m.id.localeCompare(y.m.id));
  let made=0;
  for(const e of endangered){
    if(made>=NPC.copiesPerWeek)break;
    if(Object.values(s.projects).some(p=>p.status==='active'&&p.kind==='copy'&&p.sourceManuscript===e.m.id))continue;
    for(const c of e.cs){
      const region=copyRegion(w,c);
      const scribe=c.holder.startsWith('actor:')?(isScribe(w,c.holder.slice(6))&&npcEligible(w,w.actors[c.holder.slice(6)])?c.holder.slice(6):null):cands.find(x=>w.actors[x]?.regionId===region&&npcEligible(w,w.actors[x])&&isScribe(w,x)&&!activeProject(w,x)&&physicalAccess(w,x,c));
      if(!scribe||activeProject(w,scribe))continue;
      const toLib=!e.lib&&!!lib?.open;
      if(!e.need&&!toLib)continue;
      const libInst=w.institutions?.records?.[LIBRARY];
      const payer=toLib&&libInst?.treasury>=COSTS.copy?null:'actor:'+scribe;
      if(payer&&!(w.actors[scribe].gold>=30))continue;
      try{
        if(!payer){libInst.treasury-=COSTS.copy;w.regions[w.actors[scribe].regionId].treasury+=COSTS.copy;}
        startCopy(w,scribe,{copy:c.id,destination:toLib?LIBRARY:(c.holder.startsWith('actor:')?'self':'venue'),commission:payer?null:LIBRARY},{charge:!!payer,payer,courier:toLib});
        made++;break;
      }catch{if(!payer){libInst.treasury+=COSTS.copy;w.regions[w.actors[scribe].regionId].treasury-=COSTS.copy;}}
    }
  }
}

// ---------- read-only views ----------
const conditionBand=c=>c>=80?'fine':c>=50?'worn':c>=20?'fragile':'crumbling';
const STANDING=[[100,'Illustrious'],[50,'Eminent'],[20,'Respected'],[5,'Noted'],[0,'Unknown']];
const standing=r=>STANDING.find(([t])=>r>=t)[1];
function authorList(w,viewer,m){if(m.anonymous&&!isAuthor(m,viewer))return [];const hidden=hiddenHeirs(w,viewer);return m.authors.map(x=>{const a=w.actors[x];const visible=a&&!hidden.has(x)&&!(a.concealed||a.hidden||a.incognito||a.disguised||a.secretIdentity)&&!a.provisionalAge;return visible?{id:x,name:a.name}:{id:null,name:'An unnamed hand'};});}
export function manuscriptSummary(w,viewer,m){const read=canRead(w,viewer,m);return {id:m.id,title:m.title,field:m.field,fieldLabel:FIELDS[m.field],form:m.form,language:m.language,day:m.day,access:m.access,status:m.status,anonymous:m.anonymous,authors:authorList(w,viewer,m),surviving:liveCopies(w,m).length,quality:read?m.quality:null,readable:read};}
function holderLabel(w,viewer,holder){if(holder.startsWith('actor:'))return holder==='actor:'+viewer?'your collection':'a private collection';return resolveVenue(w,holder)?.label??'an unknown archive';}
function copySummary(w,viewer,c){const r=copyRegion(w,c),m=state(w).manuscripts[c.manuscript];return {id:c.id,manuscript:m.id,holder:holderLabel(w,viewer,c.holder),region:c.holder.startsWith('actor:')&&c.holder!=='actor:'+viewer?null:r,regionName:c.holder.startsWith('actor:')&&c.holder!=='actor:'+viewer?null:w.regions?.[r]?.name??null,condition:conditionBand(c.condition),autograph:c.autograph,canStudy:canStudy(w,viewer,c,m),title:canRead(w,viewer,m,c)?m.title??null:null};}
function canStudy(w,viewer,c,m){const a=w.actors?.[viewer];if(!a?.alive||captive(w,viewer)||traveling(w,viewer))return false;return physicalAccess(w,viewer,c)&&canRead(w,viewer,m,c)&&(m.form==='primer'||isLiterate(w,viewer))&&learner(w,viewer).lastStudy!==w.day;}
function projectSummary(w,viewer,p){return {id:p.id,kind:p.kind,form:p.form,field:p.field,progress:p.progress,required:p.required,venue:p.venue?resolveVenue(w,p.venue)?.label??null:null,lead:p.actor===viewer,coauthors:p.coauthors.length,open:!!p.open,stalled:p.stalled};}
export function knowledgeView(w,viewerId){
  const s=state(w),a=w.actors?.[viewerId];if(!a)throw Error('Character unavailable');
  const fields={};for(const f of Object.keys(FIELDS)){const k=knowledgeOf(w,viewerId,f);if(k>0)fields[f]={label:FIELDS[f],level:round1(k)};}
  const l=s.learning[viewerId],rep=l?.reputation??0,p=activeProject(w,viewerId);
  const seen=observedRegions(w,viewerId),regionLevels={};for(const r of seen)if(s.regionLevels[r])regionLevels[r]={...s.regionLevels[r]};
  const lib=w.institutions?.records?.[LIBRARY];
  return {fields,literate:isLiterate(w,viewerId),reputation:rep,standing:standing(rep),
    project:p?projectSummary(w,viewerId,p):null,
    collection:Object.values(s.copies).filter(c=>!c.destroyed&&c.holder==='actor:'+viewerId).map(c=>copySummary(w,viewerId,c)),
    authored:(l?.authored??[]).map(id=>s.manuscripts[id]).filter(Boolean).map(m=>manuscriptSummary(w,viewerId,m)),
    openProjects:Object.values(s.projects).filter(q=>q.status==='active'&&q.kind==='author'&&q.open&&w.actors[q.actor]?.regionId===a.regionId&&q.actor!==viewerId).map(q=>projectSummary(w,viewerId,q)),
    regionLevels,
    library:lib?{id:LIBRARY,name:lib.name,keeper:'rowan',keeperName:w.actors.rowan?.name??null,oath:w.actors.rowan?.enduringOath??'preserve-grand-library',region:lib.region,open:!lib.closed,holdings:Object.values(s.copies).filter(c=>!c.destroyed&&c.holder===LIBRARY).length}:null,
    vocabulary:{fields:FIELDS,forms:Object.fromEntries(Object.entries(FORMS).map(([k,f])=>[k,f.label])),languages:languages(w),access:ACCESS},costs:COSTS,thresholds:THRESHOLDS};
}
export function libraryView(w,viewerId,venueKey=LIBRARY){
  const s=state(w),v=resolveVenue(w,venueKey);if(!v)throw Error('Unknown library or scriptorium');
  if(!w.actors?.[viewerId])throw Error('Character unavailable');
  const holdings=Object.values(s.copies).filter(c=>!c.destroyed&&c.holder===v.key).filter(c=>canKnowExists(w,viewerId,s.manuscripts[c.manuscript])).map(c=>({...copySummary(w,viewerId,c),manuscript:manuscriptSummary(w,viewerId,s.manuscripts[c.manuscript])})).sort((x,y)=>x.manuscript.title.localeCompare(y.manuscript.title)||x.id.localeCompare(y.id));
  const out={venue:v.key,name:v.label,region:v.region,regionName:w.regions?.[v.region]?.name??null,open:v.open,present:presentAt(w,viewerId,v),holdings,levels:{...(s.institutionLevels[v.key]??{})},
    accessRules:['Public works may be studied by any visitor present, including young readers','Restricted works are open to authors, granted readers and the house\'s members, alumni, patrons and keeper','Secret works are never shelved']};
  if(v.key===LIBRARY){const lib=w.institutions.records[LIBRARY];out.keeper={id:'rowan',name:w.actors.rowan?.name??null,oath:w.actors.rowan?.enduringOath??'preserve-grand-library'};out.founder=lib.founder;out.acquisitions=s.library.acquisitions.slice(-20).filter(x=>s.manuscripts[x.manuscript]&&canKnowExists(w,viewerId,s.manuscripts[x.manuscript])).map(x=>({day:x.day,via:x.via,manuscript:x.manuscript,title:s.manuscripts[x.manuscript].title}));}
  return out;
}
export function manuscriptView(w,viewerId,msId){
  const s=state(w),m=s.manuscripts[msId];if(!m||!canKnowExists(w,viewerId,m))throw Error('Manuscript not found');
  const out=manuscriptSummary(w,viewerId,m);
  out.derivedFrom=m.derivedFrom.filter(x=>s.manuscripts[x]&&canKnowExists(w,viewerId,s.manuscripts[x]));
  out.derivatives=Object.values(s.manuscripts).filter(x=>x.derivedFrom.includes(m.id)&&canKnowExists(w,viewerId,x)).map(x=>x.id);
  if(out.readable){
    out.copies=liveCopies(w,m).map(c=>copySummary(w,viewerId,c));
    const showActor=x=>x&&(x===viewerId||(!m.anonymous&&isAuthor(m,x)&&authorList(w,viewerId,m).some(a=>a.id===x)));
    out.provenance=m.provenance.map(e=>({day:e.day,event:e.event,actor:showActor(e.actor)?e.actor:undefined,holder:e.holder?holderLabel(w,viewerId,e.holder):undefined}));
    if(m.form==='chronicle'){out.covers=m.covers;out.entries=redactChronicle(w,m.entries);}
  }
  return out;
}
// Integrity check: every catalogued holding is a real copy of a real manuscript record.
export function libraryIntegrity(w){const s=state(w),issues=[];for(const c of Object.values(s.copies)){const m=s.manuscripts[c.manuscript];if(!m)issues.push(`copy ${c.id} has no manuscript`);else if(!m.copies.includes(c.id))issues.push(`copy ${c.id} not listed on ${m.id}`);}for(const a of s.library.acquisitions)if(!s.copies[a.copy]||!s.manuscripts[a.manuscript])issues.push(`acquisition of ${a.copy} is not a real copy`);for(const m of Object.values(s.manuscripts))for(const c of m.copies)if(!s.copies[c])issues.push(`${m.id} lists missing copy ${c}`);return issues;}
