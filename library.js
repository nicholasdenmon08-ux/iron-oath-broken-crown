// The Grand Library of Nicholi De'mon as a place and an institution (Age of Knowledge, part two).
// Builds on knowledge.js (manuscripts, copies, study, reliability classes) and institutions.js (the canonical
// 'grand-library' academy record, its members, treasury and keeper). Server-authoritative, renderer-independent.
//
//  * The physical seat: one library establishment in the Grand Library's region (the one whose settlement lies
//    nearest the kingdom's heart), remembered in w.knowledge.library.seat and re-chosen only if the library moves.
//    Inside: a reading room (the catalogue), a scriptorium (scribes and commissioned copies) and an archive
//    (documented records, memoirs and disputed accounts, kept side by side and never merged).
//  * Institutional learning: resident scholars (the academy's members in its region) study the shelves and teach
//    one another every day; weekly stipends come from the library's own treasury, never from nowhere.
//  * Rowan, Keeper of the Grand Library, acts weekly from Rowan's own motives (the oath to preserve the library,
//    endangered works, a memoir due, gaps in the collection, promising readers). No player action can direct Rowan.
//    Rowan's choices: commission or make a copy, write a chronicle or a memoir, write to a holder of a missing
//    work, or issue a Keeper's Summons to a player.
//  * Player actions (POST /library): commission a copy from a resident scribe, study under a resident scholar,
//    answer or present a Keeper's Summons. Reading and conversation never advance the clock; commissioning and
//    tutoring use one of the day's three activity turns, like other activities. No free text anywhere.
import {migrateKnowledge,knowledgeOf,studyManuscript,teachKnowledge,knowledgeAction,commissionCopy,activeScholarlyProject,isScribe,
  manuscriptSummary,canKnowExists,canRead,disputedSubjects,disputesView,libraryView,FIELDS,COSTS,RELIABILITY,conditionBand} from './knowledge.js';
import {canSpendTurn,spendTurn,transferGold} from './integration.js';
import {moveGold} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {draw} from './variation.js';
import {careerAction} from './professions.js';

export const LIBRARY='grand-library';
export const FEES=Object.freeze({tutor:2,scribeWage:2,stipend:1,summonsStipend:5});
export const ACADEMY=Object.freeze(['scholar','physician','explorer','diplomat']);
export const LIMITS=Object.freeze({recruitBelow:4,endowBelow:40,endowAmount:60,rowanEndowFloor:1000,studyPerDay:6,teachPerDay:3,summonsOpen:3,summonsEvery:60,summonsExpires:30,readerDays:90,lendDays:20,rowanReserve:120,treasuryReserve:20,list:60});
const adult=a=>!!a?.alive&&(a.age>=18||a.kind==='authority'&&a.age==null)&&!a.provisionalAge; // canonical authorities (Rowan) carry no age
const captive=(w,id)=>!!w.warLedger?.captives?.[id];
const traveling=(w,id)=>!!(w.travel?.[id]||w.exploration?.journeys?.[id]);
const privateActor=a=>!!(a?.concealed||a?.hidden||a?.incognito||a?.disguised||a?.secretIdentity);
const roll=(secret,...p)=>draw(secret||'iron-oath-library',...p);

export function libraryState(w){
  const s=migrateKnowledge(w),L=s.library;
  L.summons??={};L.summonsSerial??=0;L.lastSummons??={};L.rowan??={choices:[]};L.rowan.choices??=[];
  L.scholarDay??=-1;L.ledger??=[];L.lent??={};L.seat??=null;L.stipendDue??={};
  return L;
}
const record=w=>w.institutions?.records?.[LIBRARY]??null;
function ledger(L,w,entry){L.ledger.push({day:w.day,...entry});if(L.ledger.length>300)L.ledger.splice(0,L.ledger.length-300);}

// ---------- the physical seat ----------
const seatCache=new WeakMap();
function chooseSeat(w,region){
  const P=w.geography?.places;if(!P)return null;
  let c=seatCache.get(P);if(!c){c={};seatCache.set(P,c);}
  if(region in c)return c[region];
  const k=Object.values(P).find(p=>p.type==='kingdom'&&p.region===region),cx=k?.x??50,cy=k?.y??50;
  const rank=p=>{const s=P[p.parent];return [s?.type==='city'?0:1,Math.hypot((s?.x??p.x??0)-cx,(s?.y??p.y??0)-cy)];};
  const libs=Object.values(P).filter(p=>p.type==='library'&&p.region===region).map(p=>({p,r:rank(p)})).sort((a,b)=>a.r[0]-b.r[0]||a.r[1]-b.r[1]||a.p.id.localeCompare(b.p.id));
  return c[region]=libs[0]?.p.id??null;
}
export function grandLibrarySeat(w){
  const i=record(w),P=w.geography?.places;if(!i||!P)return null;
  const stored=w.knowledge?.library?.seat;
  if(stored&&P[stored]?.type==='library'&&P[stored].region===i.region)return stored;
  return chooseSeat(w,i.region);
}
export const isGrandLibraryPlace=(w,placeId)=>!!placeId&&grandLibrarySeat(w)===placeId;
const locationOf=(w,id)=>w.exploration?.locations?.[id]??null;
export function atSeat(w,id){const a=w.actors?.[id],i=record(w),seat=grandLibrarySeat(w);return !!(a?.alive&&i&&seat&&a.regionId===i.region&&locationOf(w,id)===seat&&!traveling(w,id)&&!captive(w,id));}
function requireVisitor(w,id){
  const a=w.actors?.[id];if(!a?.alive)throw Error('Character unavailable');
  if(captive(w,id))throw Error('Captives cannot visit the library');
  if(traveling(w,id))throw Error('Finish travelling before visiting the library');
  const i=record(w);if(!i)throw Error('The Grand Library is unavailable');if(i.closed)throw Error(`${i.name} is closed`);
  if(!atSeat(w,id))throw Error('You must be inside the Grand Library');
  return a;
}

// ---------- scholars ----------
// Resident scholars: adult members of the Grand Library's academy who are in its region, free and at home.
export function residentScholars(w){
  const i=record(w);if(!i||i.closed)return [];
  return Object.keys(i.members??{}).filter(id=>id!=='rowan').map(id=>w.actors?.[id]).filter(a=>adult(a)&&a.regionId===i.region&&!captive(w,a.id)&&!traveling(w,a.id)).map(a=>a.id).sort();
}
const autonomous=a=>a?.kind==='npc'&&!a.accountId;
function bestFields(w,id,n=3){return Object.keys(FIELDS).map(f=>[f,knowledgeOf(w,id,f)]).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,n);}
const shelved=w=>Object.values(w.knowledge.copies).filter(c=>!c.destroyed&&c.holder===LIBRARY);

// ---------- daily tick ----------
export function libraryTick(w,secret){
  const L=libraryState(w),i=record(w);
  expireSummons(w,L);returnLent(w,L);
  if(!i||L.scholarDay===w.day)return;L.scholarDay=w.day;
  const seat=chooseSeat(w,i.region);if(seat&&L.seat!==seat&&!(L.seat&&w.geography?.places?.[L.seat]?.region===i.region))L.seat=seat;
  if(i.closed||!adult(w.actors.rowan)&&!residentScholars(w).length)return;
  const scholars=residentScholars(w).filter(id=>autonomous(w.actors[id])),n=scholars.length;
  if(n){
    // study: a rotating handful each day read the best shelved work above their own knowledge in their fields
    const shelf=shelved(w).filter(c=>{const m=w.knowledge.manuscripts[c.manuscript];return m&&!m.archival&&m.access!=='secret';});
    for(let k=0;k<Math.min(LIMITS.studyPerDay,n);k++){
      const id=scholars[(w.day*7+k)%n];if(activeScholarlyProject(w,id))continue;
      const fields=new Set(bestFields(w,id,3).map(([f])=>f));
      const pick=shelf.map(c=>({c,m:w.knowledge.manuscripts[c.manuscript]})).filter(({c,m})=>fields.has(m.field)&&canRead(w,id,m,c)&&m.quality*c.fidelity/100>knowledgeOf(w,id,m.field)).sort((a,b)=>b.m.quality*b.c.fidelity-a.m.quality*a.c.fidelity||a.c.id.localeCompare(b.c.id))[0];
      if(!pick)continue;
      try{const r=studyManuscript(w,id,pick.c.id);if(r.gain>0)L.stipendDue[id]=(L.stipendDue[id]??0)+1;}catch{}
    }
    // teaching: the most learned resident teaches the least learned colleague in that field
    let taught=0;
    for(const [field] of bestFields(w,scholars[w.day%n],3)){
      if(taught>=LIMITS.teachPerDay)break;
      const byLevel=scholars.map(id=>[id,knowledgeOf(w,id,field)]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
      const [mentor,mk]=byLevel[0],[student,sk]=byLevel[byLevel.length-1];
      if(mentor===student||mk-sk<10)continue;
      try{teachKnowledge(w,mentor,student,field);taught++;L.stipendDue[mentor]=(L.stipendDue[mentor]??0)+1;}catch{}
    }
  }
  // weekly stipends from the library's own treasury, only for scholars who actually worked, never below the reserve
  if(w.day%7===0){
    for(const id of Object.keys(L.stipendDue).sort()){
      if(!(i.treasury-FEES.stipend>=LIMITS.treasuryReserve))break;
      if(w.actors[id]?.alive)try{moveGold(w,'institution:'+LIBRARY,'actor:'+id,FEES.stipend,'library stipend');ledger(L,w,{kind:'stipend',to:id,amount:FEES.stipend});}catch{}
    }
    L.stipendDue={};
  }
  if(w.day%7===3)rowanScholarship(w,secret,L);
}

// ---------- lending (a summoned reader lends a rare work so that it can be copied) ----------
function returnLent(w,L){
  for(const [copyId,loan] of Object.entries(L.lent)){
    const c=w.knowledge.copies[copyId];if(!c){delete L.lent[copyId];continue;}
    const copying=Object.values(w.knowledge.projects).some(p=>p.status==='active'&&p.kind==='copy'&&p.source===copyId);
    if(copying&&w.day<loan.until)continue;
    if(c.holder===LIBRARY){c.holder=loan.returnTo;c.provenance.push({day:w.day,event:'returned',holder:loan.returnTo});}
    delete L.lent[copyId];
  }
}

// ---------- Rowan, Keeper of the Grand Library ----------
// Motive scores (0..1) from Rowan's oath and the state of the library; the highest score above .2 is acted on.
export function rowanMotives(w,L=libraryState(w)){
  const s=w.knowledge,r=w.actors.rowan,i=record(w);
  const copying=new Set(Object.values(s.projects).filter(p=>p.status==='active'&&p.kind==='copy').map(p=>p.sourceManuscript));
  const endangered=shelved(w).map(c=>({c,m:s.manuscripts[c.manuscript]})).filter(({c,m})=>m&&!m.archival&&m.access!=='secret'&&!copying.has(m.id)&&(m.copies.filter(x=>!s.copies[x]?.destroyed).length<2||c.condition<40));
  const held=new Set(shelved(w).map(c=>c.manuscript));
  const lacking=Object.values(s.copies).filter(c=>!c.destroyed&&c.holder.startsWith('actor:')&&!held.has(c.manuscript)&&!copying.has(c.manuscript)).filter(c=>{const m=s.manuscripts[c.manuscript],h=w.actors[c.holder.slice(6)];return m&&!m.archival&&m.access==='public'&&adult(h)&&h.id!=='rowan';});
  const lastMemoir=s.learning?.rowan?.lastMemoir,lastChronicle=s.chronicleCursor?.[i?.region];
  const oath=r?.enduringOath==='preserve-grand-library'?1:.5;
  return {
    preserve:endangered.length?Math.min(1,.5+endangered.length*.15)*oath:0, // the oath: any endangered work outweighs a memoir
    gather:lacking.length?Math.min(.7,.3+lacking.length*.05)*oath:0,
    memoir:!Number.isFinite(lastMemoir)||w.day-lastMemoir>=365?.55:0,
    chronicle:!Number.isFinite(lastChronicle)||w.day-lastChronicle>=180?.5:0,
    summon:summonsCandidates(w,L).length?.45:0,
    recruit:residentScholars(w).length<LIMITS.recruitBelow&&recruitCandidates(w).length?.6*oath:0,
    endow:(i?.treasury??0)<LIMITS.endowBelow&&(r?.gold??0)>=LIMITS.rowanEndowFloor?.55*oath:0,
    _endangered:endangered,_lacking:lacking
  };
}
function rowanJournal(w,event,detail){const h=w.rowanHouse;if(!h)return;h.chronicle.push({day:w.day,event,detail});h.chronicle=h.chronicle.slice(-200);}
function rowanScholarship(w,secret,L){
  const r=w.actors.rowan,i=record(w);
  if(!adult(r)||captive(w,'rowan')||traveling(w,'rowan')||r.regionId!==i.region||i.closed)return;
  answerLetters(w,L);keeperAdmissions(w,L);
  const m=rowanMotives(w,L),busy=activeScholarlyProject(w,'rowan');
  const options=[['preserve',m.preserve],['gather',m.gather],['memoir',busy?0:m.memoir],['chronicle',busy?0:m.chronicle],['summon',m.summon],['recruit',m.recruit],['endow',m.endow]]
    .map(([k,v])=>[k,v+roll(secret,'rowan-motive',w.day,k)*.05]).filter(([,v])=>v>.2).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  let done=null;
  for(const [choice] of options){
    try{
      if(choice==='preserve')done=rowanPreserve(w,m._endangered);
      else if(choice==='gather')done=rowanWrite(w,m._lacking);
      else if(choice==='memoir'||choice==='chronicle'){if(!canSpendTurn(w,'rowan')||!(r.gold>=LIMITS.rowanReserve))continue;knowledgeAction(w,'rowan',{action:'research',form:choice,venue:LIBRARY,deposit:true,access:'public'},secret);done={choice};rowanJournal(w,choice==='memoir'?'began memoir':'began chronicle',i.region);}
      else if(choice==='summon')done=issueSummons(w,L);
      else if(choice==='recruit')done=recruitScholar(w,L);
      else if(choice==='endow'){moveGold(w,'actor:rowan','institution:'+LIBRARY,LIMITS.endowAmount,'keeper endowment');ledger(L,w,{kind:'endowment',from:'rowan',amount:LIMITS.endowAmount});rowanJournal(w,'endowed the library',i.region);done={choice};}
    }catch{done=null;}
    if(done){L.rowan.choices.push({day:w.day,choice,motives:Object.fromEntries(Object.entries(m).filter(([k])=>!k.startsWith('_')).map(([k,v])=>[k,Math.round(v*100)/100]))});L.rowan.choices=L.rowan.choices.slice(-50);return done;}
  }
  return null;
}
function freeScribe(w,exclude=[]){return residentScholars(w).filter(id=>autonomous(w.actors[id])&&!exclude.includes(id)&&isScribe(w,id)&&!activeScholarlyProject(w,id)).sort((a,b)=>knowledgeOf(w,b,'letters')-knowledgeOf(w,a,'letters')||a.localeCompare(b))[0]??null;}
function rowanPreserve(w,endangered){
  const r=w.actors.rowan;if(!(r.gold>=LIMITS.rowanReserve+COSTS.copy+FEES.scribeWage))return null;
  const e=endangered.sort((a,b)=>a.c.condition-b.c.condition||a.c.id.localeCompare(b.c.id))[0];if(!e)return null;
  const scribe=freeScribe(w);
  if(scribe){commissionCopy(w,scribe,e.c.id,{destination:LIBRARY,payer:'actor:rowan'});transferGold(w,'actor:rowan','actor:'+scribe,FEES.scribeWage,'scribe wage');}
  else{if(!canSpendTurn(w,'rowan'))return null;knowledgeAction(w,'rowan',{action:'copy',copy:e.c.id,destination:LIBRARY});}
  rowanJournal(w,'commissioned a copy',record(w).region);
  return {choice:'preserve',manuscript:e.m.id,scribe:scribe??'rowan'};
}
// Rowan writes (a templated letter, through the household's existing correspondence) to the holder of a work
// the library lacks. The holder decides for themselves when the letter is answered.
function rowanWrite(w,lacking){
  const h=w.rowanHouse;if(!h||!canSpendTurn(w,'rowan'))return null;
  const asked=new Set(h.letters.filter(l=>l.subject==='Request for a manuscript'&&w.day-l.day<120).map(l=>l.copy));
  const c=lacking.filter(c=>!asked.has(c.id)).sort((a,b)=>w.knowledge.manuscripts[b.manuscript].quality-w.knowledge.manuscripts[a.manuscript].quality||a.id.localeCompare(b.id))[0];if(!c)return null;
  spendTurn(w,'rowan','scholarly correspondence');
  h.letters.push({day:w.day,to:c.holder.slice(6),subject:'Request for a manuscript',status:'sent',copy:c.id,manuscript:c.manuscript});h.letters=h.letters.slice(-200);
  rowanJournal(w,'wrote to a scholar',null);
  return {choice:'gather',manuscript:c.manuscript};
}
function answerLetters(w,L){
  for(const l of w.rowanHouse?.letters??[]){
    if(l.subject!=='Request for a manuscript'||l.status!=='answered'||l.libraryOutcome)continue;
    const h=w.actors[l.to],c=w.knowledge.copies[l.copy];
    let outcome='declined';
    // the holder's own choice: an autonomous NPC who trusts the Keeper (or loves learning) and can copy agrees
    if(h&&autonomous(h)&&adult(h)&&c&&!c.destroyed&&c.holder==='actor:'+h.id&&!activeScholarlyProject(w,h.id)&&isScribe(w,h.id)&&((h.trust?.rowan??50)>=40||h.ambition==='knowledge')&&w.actors.rowan.gold>=LIMITS.rowanReserve+COSTS.copy){
      try{commissionCopy(w,h.id,c.id,{destination:LIBRARY,payer:'actor:rowan'});outcome='copy promised';}catch{}
    }
    if(h&&!autonomous(h))outcome='awaiting the holder';
    l.libraryOutcome=outcome;
  }
}

// ---------- staffing: applicants and recruits (each NPC decides for themselves) ----------
const academyProfession=a=>ACADEMY.find(p=>a.professions?.[p]?.active)??null;
function admit(w,L,id,via){const i=record(w);i.members[id]={joined:w.day,via};delete i.applications?.[id];(i.history??=[]).push({day:w.day,event:'admitted',actor:id,by:'rowan'});if(i.history.length>200)i.history.splice(0,i.history.length-200);ledger(L,w,{kind:'admitted',actor:id,via});}
// The keeper reviews written applications (an NPC's own choice to apply) with the institution's ordinary rules.
function keeperAdmissions(w,L){
  const i=record(w);if(!i||i.closed)return;let n=0;
  for(const id of Object.keys(i.applications??{}).sort()){const a=w.actors[id];if(n>=3)break;if(adult(a)&&a.regionId===i.region&&academyProfession(a)&&!i.members[id]){admit(w,L,id,'application');n++;}}
}
function recruitCandidates(w){
  const i=record(w);if(!i)return [];
  return Object.values(w.actors).filter(a=>autonomous(a)&&adult(a)&&a.regionId===i.region&&!i.members?.[a.id]&&!captive(w,a.id)&&!traveling(w,a.id)&&!privateActor(a)&&knowledgeOf(w,a.id,'letters')>=20).map(a=>a.id).sort().slice(0,200);
}
// Rowan offers a reader's post; the NPC accepts only from their own motives: a love of learning, an existing learned
// profession, or want (little gold), and only if they can take up scholarship (at most three active careers).
function recruitScholar(w,L){
  const cands=recruitCandidates(w).map(id=>w.actors[id]).sort((a,b)=>(b.ambition==='knowledge')-(a.ambition==='knowledge')||(academyProfession(b)?1:0)-(academyProfession(a)?1:0)||knowledgeOf(w,b.id,'letters')-knowledgeOf(w,a.id,'letters')||a.id.localeCompare(b.id));
  for(const a of cands.slice(0,5)){
    const willing=a.ambition==='knowledge'||!!academyProfession(a)||(a.gold??0)<80;
    if(!willing){ledger(L,w,{kind:'declined post',actor:a.id});continue;}
    if(!academyProfession(a))try{careerAction(w,a.id,{action:'join',profession:'scholar'});}catch{ledger(L,w,{kind:'declined post',actor:a.id});continue;}
    admit(w,L,a.id,'keeper\'s offer');rowanJournal(w,'appointed a scholar',record(w).region);
    return {choice:'recruit',actor:a.id};
  }
  return null;
}

// ---------- the Keeper's Summons ----------
function summonsCandidates(w,L){
  const s=w.knowledge,out=[],open=Object.values(L.summons).filter(x=>x.status==='open'||x.status==='accepted');
  if(open.length>=LIMITS.summonsOpen)return out;
  const held=new Set(shelved(w).map(c=>c.manuscript)),busy=new Set(open.map(x=>x.to)),hidden=hiddenHeirs(w,null);
  const fit=a=>a?.kind==='player'&&adult(a)&&!privateActor(a)&&!hidden.has(a.id)&&!busy.has(a.id)&&!(w.day-(L.lastSummons[a.id]??-Infinity)<LIMITS.summonsEvery);
  for(const c of Object.values(s.copies)){if(c.destroyed||!c.holder.startsWith('actor:'))continue;const a=w.actors[c.holder.slice(6)],m=s.manuscripts[c.manuscript];if(fit(a)&&m&&m.access==='public'&&!m.archival&&!held.has(m.id))out.push({to:a.id,reason:'rare-work',copy:c.id,manuscript:m.id,weight:2+m.quality/100});}
  for(const [id,l] of Object.entries(s.learning??{})){const a=w.actors[id];if(fit(a)&&(l.reputation??0)>=20)out.push({to:id,reason:'scholar',weight:1+Math.min(1,(l.reputation??0)/100)});}
  return out.sort((a,b)=>b.weight-a.weight||a.to.localeCompare(b.to));
}
function issueSummons(w,L){
  const c=summonsCandidates(w,L)[0];if(!c)return null;
  const id='summons-'+(++L.summonsSerial);
  L.summons[id]={id,to:c.to,day:w.day,expires:w.day+LIMITS.summonsExpires,reason:c.reason,copy:c.copy??null,manuscript:c.manuscript??null,status:'open'};
  L.lastSummons[c.to]=w.day;
  const i=record(w),title=c.manuscript?w.knowledge.manuscripts[c.manuscript].title:null;
  (w.notices??=[]).push({actor:c.to,day:w.day,kind:'keeper-summons',text:`${w.actors.rowan?.name??'The Keeper'}, Keeper of ${i.name}, summons you to the Grand Library`+(title?` and asks to see your copy of ${title}.`:' to read among its scholars.')});
  rowanJournal(w,'issued summons',null);
  return {choice:'summon',summons:id};
}
function expireSummons(w,L){for(const x of Object.values(L.summons))if((x.status==='open'||x.status==='accepted')&&w.day>x.expires)x.status='expired';const ids=Object.keys(L.summons);if(ids.length>200)for(const k of ids.slice(0,ids.length-200))delete L.summons[k];}

// ---------- player actions (POST /library) ----------
export function libraryAction(w,id,b={}){
  const L=libraryState(w),s=w.knowledge;
  switch(b?.action){
    case 'answer':{const x=L.summons[b.summons];if(!x||x.to!==id)throw Error('Summons not found');if(x.status!=='open')throw Error('This summons has already been answered');if(!['accept','decline'].includes(b.answer))throw Error('Answer accept or decline');x.status=b.answer==='accept'?'accepted':'declined';x.answered=w.day;return {summons:x.id,status:x.status};}
    case 'present':{
      const x=L.summons[b.summons];if(!x||x.to!==id)throw Error('Summons not found');if(x.status!=='accepted')throw Error('Accept the summons first');
      const a=requireVisitor(w,id),i=record(w);
      x.status='honoured';x.honoured=w.day;s.library.readers[id]=w.day+LIMITS.readerDays;
      const out={summons:x.id,status:x.status,readerUntil:s.library.readers[id],stipend:0,lent:false};
      if(i.treasury-FEES.summonsStipend>=LIMITS.treasuryReserve){moveGold(w,'institution:'+LIBRARY,'actor:'+id,FEES.summonsStipend,'keeper summons stipend');ledger(L,w,{kind:'summons stipend',to:id,amount:FEES.summonsStipend});out.stipend=FEES.summonsStipend;}
      const c=x.copy&&s.copies[x.copy];
      if(x.reason==='rare-work'&&b.lend===true&&c&&!c.destroyed&&c.holder==='actor:'+id){
        const scribe=freeScribe(w);
        if(scribe&&w.actors.rowan?.gold>=COSTS.copy+FEES.scribeWage){
          c.holder=LIBRARY;c.provenance.push({day:w.day,event:'lent',from:id,holder:LIBRARY});L.lent[c.id]={returnTo:'actor:'+id,until:w.day+LIMITS.lendDays,day:w.day};
          try{commissionCopy(w,scribe,c.id,{destination:LIBRARY,payer:'actor:rowan'});transferGold(w,'actor:rowan','actor:'+scribe,FEES.scribeWage,'scribe wage');out.lent=true;}
          catch(e){c.holder='actor:'+id;c.provenance.pop();delete L.lent[c.id];}
        }
      }
      void a;rowanJournal(w,'received a summoned reader',null);return out;
    }
    case 'commission':{
      const a=requireVisitor(w,id);if(!adult(a))throw Error('Only adults may commission copies');
      const c=s.copies[b.copy];if(!c||c.destroyed||c.holder!==LIBRARY)throw Error('Choose a work on the library\'s shelves');
      const m=s.manuscripts[c.manuscript];if(!canRead(w,id,m,c))throw Error('This manuscript is restricted');
      if(!['self',LIBRARY].includes(b.destination))throw Error('Choose your own collection or the library\'s shelves');
      if(!canSpendTurn(w,id))throw Error('No activity turns remaining today');
      if(!(a.gold>=COSTS.copy+FEES.scribeWage))throw Error(`Requires ${COSTS.copy+FEES.scribeWage} gold (materials and the scribe's wage)`);
      const scribe=freeScribe(w);if(!scribe)throw Error('No scribe is free in the scriptorium today');
      const p=commissionCopy(w,scribe,c.id,{destination:b.destination,payer:'actor:'+id,recipient:b.destination==='self'?id:null});
      transferGold(w,'actor:'+id,'actor:'+scribe,FEES.scribeWage,'scribe wage');spendTurn(w,id,'commissioning a copy');
      return {project:p.id,scribe:{id:scribe,name:w.actors[scribe].name},days:p.required,cost:COSTS.copy+FEES.scribeWage};
    }
    case 'tutor':{
      const a=requireVisitor(w,id);if(!adult(a))throw Error('Tutoring under the scholars is for adults; young readers may study public works');
      if(!Object.hasOwn(FIELDS,b.field))throw Error('Unknown field of knowledge');
      if(!residentScholars(w).includes(b.scholar)||!autonomous(w.actors[b.scholar]))throw Error('That scholar is not in residence');
      if(!canSpendTurn(w,id))throw Error('No activity turns remaining today');
      if(!(a.gold>=FEES.tutor))throw Error(`Requires ${FEES.tutor} gold for the scholar's fee`);
      const r=teachKnowledge(w,b.scholar,id,b.field);
      transferGold(w,'actor:'+id,'actor:'+b.scholar,FEES.tutor,'tutoring fee');spendTurn(w,id,'study under a scholar');
      return {...r,scholar:{id:b.scholar,name:w.actors[b.scholar].name}};
    }
    default:throw Error('Unknown library action');
  }
}

// ---------- views ----------
function scholarCard(w,id){const a=w.actors[id];return {id,name:a.name,fields:bestFields(w,id,3).map(([f,v])=>({field:f,label:FIELDS[f],level:Math.round(v)})),busy:!!activeScholarlyProject(w,id),scribe:isScribe(w,id)};}
const CLASSES=['documented','recollection','disputed','scholarly'];
// GET /library?place=<id>: what a visitor to a library establishment sees. Only the Grand Library's seat has rooms.
export function libraryPlaceView(w,viewer,placeId){
  const a=w.actors?.[viewer];if(!a)throw Error('Character unavailable');
  const P=w.geography?.places,place=P?.[placeId];if(!place||place.type!=='library')throw Error('Unknown library');
  if(!isGrandLibraryPlace(w,placeId))return {place:{id:place.id,name:place.name},grand:false,seat:grandLibrarySeat(w),note:'A town library: study in the stacks here. The Grand Library of Nicholi De\'mon keeps the realm\'s manuscripts.'};
  const L=libraryState(w),i=record(w),s=w.knowledge,present=atSeat(w,viewer);
  const base=libraryView(w,viewer,LIBRARY);
  const reading={};for(const k of CLASSES)reading[k]=[];
  const archive={documented:[],recollection:[],disputed:[]};
  // one catalogue entry per work: the best-kept shelved copy, with the number of copies on these shelves
  const byWork=new Map();for(const h of base.holdings){const prev=byWork.get(h.manuscript.id),cond=s.copies[h.id].condition;if(!prev||cond>s.copies[prev.id].condition)byWork.set(h.manuscript.id,{...h,copiesHere:(prev?.copiesHere??0)+1});else prev.copiesHere++;}
  for(const h of byWork.values()){const m=s.manuscripts[h.manuscript.id];if(m.archival)archive[m.reliability]?.push(h);else reading[m.reliability??'scholarly'].push(h);}
  for(const k of Object.keys(reading))reading[k]=reading[k].slice(0,LIMITS.list);for(const k of Object.keys(archive))archive[k]=archive[k].slice(0,LIMITS.list);
  const scholars=residentScholars(w).filter(id=>autonomous(w.actors[id])&&!privateActor(w.actors[id])).map(id=>scholarCard(w,id));
  const copying=Object.values(s.projects).filter(p=>p.status==='active'&&p.kind==='copy'&&(p.venue===LIBRARY||p.destination===LIBRARY)).map(p=>({id:p.id,title:canKnowExists(w,viewer,s.manuscripts[p.sourceManuscript])?s.manuscripts[p.sourceManuscript].title:null,progress:p.progress,required:p.required,mine:p.commission==='actor:'+viewer||p.destination==='actor:'+viewer}));
  const r=w.actors.rowan;
  return {place:{id:place.id,name:place.name},grand:true,name:i.name,founder:i.founder,open:!i.closed,present,
    keeper:{name:r?.name??null,oath:r?.enduringOath??null,inResidence:!!(adult(r)&&r.regionId===i.region&&!traveling(w,'rowan')&&!captive(w,'rowan'))},
    reliability:RELIABILITY,
    rooms:{
      reading:{label:'Reading room',works:reading},
      scriptorium:{label:'Scriptorium',scribes:scholars.filter(x=>x.scribe),copying:copying.slice(0,20),costs:{materials:COSTS.copy,wage:FEES.scribeWage}},
      archive:{label:'Archive',records:archive,memoirs:[...byWork.values()].filter(h=>h.manuscript.form==='memoir').slice(0,LIMITS.list),disputes:disputedSubjects(w,viewer,12)},
      scholars:{label:'Scholars\' gallery',scholars,fee:FEES.tutor}
    },
    summons:Object.values(L.summons).filter(x=>x.to===viewer&&['open','accepted'].includes(x.status)).map(x=>({id:x.id,day:x.day,expires:x.expires,reason:x.reason,status:x.status,title:x.manuscript?s.manuscripts[x.manuscript]?.title??null:null,copy:x.copy})),
    readerUntil:(s.library.readers?.[viewer]??-1)>=w.day?s.library.readers[viewer]:null,
    levels:base.levels,acquisitions:base.acquisitions,turnsLeft:canSpendTurn(w,viewer)};
}
// The viewer's own summonses (for the knowledge panel), wherever they are.
export function mySummons(w,viewer){const L=w.knowledge?.library?.summons??{};return Object.values(L).filter(x=>x.to===viewer&&['open','accepted'].includes(x.status)).map(x=>({id:x.id,day:x.day,expires:x.expires,reason:x.reason,status:x.status,title:x.manuscript?w.knowledge.manuscripts[x.manuscript]?.title??null:null}));}
export {disputesView,conditionBand};
// Integrity: every summons belongs to a real player, every loan to a real copy, stipends never overdraw.
export function libraryPlaceIntegrity(w){
  const L=libraryState(w),issues=[];
  for(const x of Object.values(L.summons))if(!w.actors[x.to])issues.push(`summons ${x.id} to unknown actor`);
  for(const k of Object.keys(L.lent))if(!w.knowledge.copies[k])issues.push(`loan of missing copy ${k}`);
  const i=record(w);if(i&&i.treasury<0)issues.push('library treasury overdrawn');
  for(const m of Object.values(w.knowledge.manuscripts)){if(!RELIABILITY[m.reliability])issues.push(`${m.id} has no reliability class`);if(m.form==='chronicle'&&m.reliability!=='documented'||m.form==='memoir'&&m.reliability!=='recollection'||m.form==='account'&&m.reliability!=='disputed')issues.push(`${m.id} has the wrong reliability for its form`);
    if((m.form==='commentary'||m.form==='translation')&&m.derivedFrom[0]&&w.knowledge.manuscripts[m.derivedFrom[0]]&&w.knowledge.manuscripts[m.derivedFrom[0]].reliability!==m.reliability)issues.push(`${m.id} differs from its source's reliability`);}
  return issues;
}
