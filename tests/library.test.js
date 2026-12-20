import test from 'node:test';import assert from 'node:assert/strict';
import {seedWorld,tick} from '../world.js';
import {institutionTick} from '../institutions.js';
import {migrateKnowledge,knowledgeAction,knowledgeTick,knowledgeOf,manuscriptView,depositRecord,recordsAbout,disputesView,disputedSubjects,publicSubjects,libraryIntegrity,PROFESSION_FIELDS,CLAIMS,RELIABILITY,COSTS,FORMS} from '../knowledge.js';
import {libraryTick,libraryAction,libraryPlaceView,grandLibrarySeat,atSeat,residentScholars,rowanMotives,libraryState,libraryPlaceIntegrity,mySummons,FEES,LIMITS} from '../library.js';
import {INFLUENCE_FIELDS,INFLUENCE_CAPS,professionXpRate,agricultureYieldMultiplier,governanceUnrestRelief,diplomacyBonus,commandMoraleBonus} from '../knowledge-influence.js';
import {careerAction} from '../professions.js';
const secret='test-secret-123456789';
const LIB="The Grand Library of Nicholi De'mon";

function mini(){
  const actor=(id,o)=>({id,name:id.toUpperCase(),kind:'npc',alive:true,age:40,regionId:'r1',gold:100,food:100,professions:{},trust:{},...o});
  const P={
    k1:{id:'k1',name:'Ashford',type:'kingdom',region:'r1',parent:null,x:50,y:50},
    c1:{id:'c1',name:'Highgate',type:'city',region:'r1',parent:'k1',x:52,y:49},
    c2:{id:'c2',name:'Farwick',type:'city',region:'r1',parent:'k1',x:5,y:90},
    lib1:{id:'lib1',name:'Highgate Library',type:'library',region:'r1',parent:'c1'},
    lib2:{id:'lib2',name:'Farwick Library',type:'library',region:'r1',parent:'c2'},
    abbey:{id:'abbey',name:'Saint Aldric',type:'religious',region:'r1'}
  };
  return {day:10,regions:{r1:{id:'r1',name:'Ashford',culture:'Ashford',treasury:100,owner:'crown-a'},r2:{id:'r2',name:'Westmark',culture:'Westmark',treasury:100,owner:'crown-b'}},
    geography:{places:P},exploration:{journeys:{},locations:{sage:'lib1',reader:'lib1',child:'lib1',monk:'abbey'}},
    rowanHouse:{members:[],letters:[],intelligence:[],chronicle:[],plan:null,lastDay:-1},notices:[],
    institutions:{records:{'grand-library':{id:'grand-library',canonicalLibrary:true,name:LIB,founder:"Nicholi De'mon",type:'academy',region:'r1',keeper:'rowan',leader:'rowan',members:{rowan:{joined:1},scribe1:{joined:2},scribe2:{joined:3},novice:{joined:4}},applications:{},apprentices:{},treasury:60,property:{library:{built:1}},history:[],politics:{alumni:{},patrons:{}}}}},
    actors:{rowan:{id:'rowan',name:'Sir Rowan Peregrine',kind:'authority',alive:true,regionId:'r1',gold:5000,food:100,enduringOath:'preserve-grand-library',trust:{}},
      sage:actor('sage',{kind:'player',accountId:'a1',shareLifeNews:true,professions:{scholar:{active:true,xp:120,level:1}}}),
      reader:actor('reader',{kind:'player',accountId:'a2',professions:{merchant:{active:true,xp:0,level:0}}}),
      child:actor('child',{kind:'player',age:12}),
      scribe1:actor('scribe1',{professions:{scholar:{active:true,xp:160,level:2}}}),
      scribe2:actor('scribe2',{professions:{clergy:{active:true,xp:60,level:1}}}),
      novice:actor('novice',{professions:{scholar:{active:true,xp:0,level:0}}}),
      lout:actor('lout',{professions:{soldier:{active:true,xp:0,level:0}}}),
      monk:actor('monk',{kind:'player',accountId:'a3',professions:{clergy:{active:true,xp:40,level:0}}}),
      far:actor('far',{kind:'player',accountId:'a4',regionId:'r2',professions:{scholar:{active:true,xp:120,level:1}}})}};
}
const settle=(w,pred,limit=80)=>{for(let i=0;i<limit&&!pred();i++){w.day++;knowledgeTick(w,secret);}};
function write(w,id,b){const r=knowledgeAction(w,id,{action:'research',venue:'grand-library',deposit:true,...b},secret);settle(w,()=>w.knowledge.projects[r.project.id].status!=='active');return w.knowledge.manuscripts[w.knowledge.projects[r.project.id].result];}
const gold=w=>Object.values(w.actors).reduce((s,a)=>s+(a.gold??0),0)+Object.values(w.regions).reduce((s,r)=>s+r.treasury,0)+Object.values(w.institutions.records).reduce((s,i)=>s+(i.treasury??0),0);

test('reliability classes: documented chronicles, recollected memoirs, disputed accounts, learned works; never merged or upgraded',()=>{
  const w=mini();
  w.chronicles={events:[{id:1,day:5,type:'death',actor:'lout',related:[]},{id:2,day:6,type:'marriage',actor:'sage',related:['scribe1']}],known:{},serial:2};
  const chron=write(w,'sage',{form:'chronicle'});assert.equal(chron.reliability,'documented');
  const memoir=write(w,'sage',{form:'memoir'});assert.equal(memoir.reliability,'recollection');assert.equal(memoir.memoirOf,'sage');assert.match(memoir.title,/^The Recollections of SAGE/);
  assert.ok(memoir.entries.some(e=>e.type==='marriage'),'the memoirist\'s own marriage is recollected');
  const treatise=write(w,'sage',{form:'treatise',field:'history'});assert.equal(treatise.reliability,'scholarly');
  const subject=publicSubjects(w,'r1').find(s=>s.type==='death');assert.ok(subject,'a public death is a subject');
  const acc=write(w,'sage',{form:'account',subject:subject.key});assert.equal(acc.reliability,'disputed');assert.ok(CLAIMS.death.includes(acc.claim));assert.equal(acc.standpoint,'Ashford');
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'account',subject:subject.key},secret),/already given your account/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'account',subject:'death:5:r1:nobody'},secret),/public event/);
  // derived works keep the class of their root; copying and restoration change nothing
  const com=write(w,'sage',{form:'commentary',source:memoir.copies[0]});assert.equal(com.reliability,'recollection');
  const before=Object.fromEntries(Object.values(w.knowledge.manuscripts).map(m=>[m.id,m.reliability]));
  knowledgeAction(w,'monk',{action:'copy',copy:acc.copies[0],destination:'grand-library'});settle(w,()=>acc.copies.length>1);
  w.knowledge.copies[acc.copies[0]].condition=50;w.day++;knowledgeAction(w,'sage',{action:'restore',copy:acc.copies[0]});
  // many agreeing accounts never make a documented record
  write(w,'reader',{form:'account',subject:subject.key});
  for(const m of Object.values(w.knowledge.manuscripts))if(before[m.id])assert.equal(m.reliability,before[m.id],m.id);
  const d=disputesView(w,'reader',subject.key);
  assert.equal(d.disputed.length,2);assert.ok(d.documented.length>=1,'the chronicle entry stands beside the accounts');assert.equal(d.documented[0].reliability,'documented');
  for(const col of ['documented','recollection','disputed'])for(const x of d[col])assert.equal(x.reliability,col,'columns never mix classes');
  assert.deepEqual(libraryIntegrity(w),[]);assert.deepEqual(libraryPlaceIntegrity(w),[]);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'record',field:'history'},secret),/Unknown manuscript form/);
});

test('migration assigns legacy reliability by form and root, idempotently',()=>{
  const old={day:9,knowledge:{manuscripts:{'ms-1':{id:'ms-1',form:'chronicle',copies:[]},'ms-2':{id:'ms-2',form:'commentary',derivedFrom:['ms-1'],copies:[]},'ms-3':{id:'ms-3',form:'treatise',copies:[]}},copies:{}}};
  migrateKnowledge(old);const once=JSON.stringify(old.knowledge);migrateKnowledge(old);assert.equal(JSON.stringify(old.knowledge),once);
  assert.deepEqual(['ms-1','ms-2','ms-3'].map(k=>old.knowledge.manuscripts[k].reliability),['documented','documented','scholarly']);
  old.knowledge.manuscripts['ms-3'].reliability='disputed';migrateKnowledge(old);assert.equal(old.knowledge.manuscripts['ms-3'].reliability,'disputed','never rewritten once set');
});

test('memoirs are privacy-safe: minors, protected heirs, concealed and non-consenting players never appear; interval enforced',()=>{
  const w=mini();
  Object.assign(w.actors,{kid:{id:'kid',name:'Kiddo',kind:'npc',alive:true,age:4,regionId:'r1',parentIds:['reader']},heir:{id:'heir',name:'Secret Heir',kind:'npc',alive:true,age:20,regionId:'r1'},priv:{id:'priv',name:'Private Player',kind:'player',alive:true,age:30,regionId:'r1'}});
  w.protectedHeirs={x:{heir:'heir',parent:'reader',guardian:'sage',status:'protected'}};
  w.chronicles={events:[{id:1,day:2,type:'birth',actor:'kid',related:['reader']},{id:2,day:3,type:'coming-of-age',actor:'heir',related:['reader']},{id:3,day:4,type:'marriage',actor:'reader',related:['priv']},{id:4,day:5,type:'death',actor:'lout',related:['reader']},{id:5,day:6,type:'coming-of-age',actor:'reader',related:[]}],known:{},serial:5};
  w.actors.reader.professions.scholar={active:true,xp:60,level:0};
  const m=write(w,'reader',{form:'memoir'}),text=JSON.stringify(manuscriptView(w,'sage',m.id));
  for(const bad of ['Kiddo','Secret Heir','Private Player','"kid"','"heir"','"priv"'])assert.ok(!text.includes(bad),bad);
  assert.ok(manuscriptView(w,'sage',m.id).entries.some(e=>e.actor==='reader'),'the memoirist consents for themself');
  w.actors.lout.concealed=true;assert.ok(!JSON.stringify(manuscriptView(w,'sage',m.id)).includes('LOUT'),'view-time redaction');
  assert.throws(()=>knowledgeAction(w,'reader',{action:'research',form:'memoir'},secret),/more life lived/);
});

test('depositRecord: verified, recollected and rumoured records stay distinct; idempotent; private people dropped; limits',()=>{
  const w=mini();w.actors.kid={id:'kid',name:'Kid',kind:'npc',alive:true,age:9,regionId:'r1'};
  const subject={type:'item',id:'blade-7',name:'Oathkeeper'};
  const rumour=depositRecord(w,{key:'blade-7:kills:rumour',kind:'heirloom',subject,verified:false,source:'rumour',actors:['lout','kid'],facts:{kills:40,maker:'Old Brann'}});
  assert.equal(rumour.reliability,'disputed');
  const fact=depositRecord(w,{key:'blade-7:forged',kind:'heirloom',subject,verified:true,source:'witnessed',day:3,region:'r1',facts:{kills:3}});
  assert.equal(fact.reliability,'documented');
  const memo=depositRecord(w,{key:'blade-7:memoir:sage',kind:'heirloom',subject,source:'memoir',author:'sage'});assert.equal(memo.reliability,'recollection');
  assert.equal(w.knowledge.manuscripts[rumour.manuscript].reliability,'disputed','a later verified record never upgrades the rumour');
  assert.deepEqual(depositRecord(w,{key:'blade-7:forged',kind:'heirloom',subject,verified:true,source:'witnessed'}),{manuscript:fact.manuscript,reliability:'documented',duplicate:true});
  assert.throws(()=>depositRecord(w,{key:'x1',kind:'heirloom',subject,verified:true,source:'rumour'}),/Only witnessed/);
  assert.throws(()=>depositRecord(w,{key:'x2',kind:'spell',subject,source:'rumour'}),/Unknown record kind/);
  assert.throws(()=>depositRecord(w,{key:'x3',kind:'heirloom',subject:{type:'item',id:'1',name:'<script>'},source:'rumour'}),/plain name/);
  assert.throws(()=>depositRecord(w,{key:'x4',kind:'heirloom',subject,source:'memoir',author:'child'}),/adult witness/);
  const r=w.knowledge.manuscripts[rumour.manuscript];assert.deepEqual(r.actors,['lout'],'minor dropped at deposit');assert.equal(r.title,'Rumour of Oathkeeper');
  const about=recordsAbout(w,'reader','item','blade-7');assert.equal(about.documented.length,1);assert.equal(about.disputed.length,1);assert.equal(about.recollection.length,1);
  assert.equal(about.documented[0].facts.kills,3);assert.equal(about.disputed[0].facts.kills,40);
  const group=disputedSubjects(w,'reader').find(g=>g.key==='item#blade-7');assert.deepEqual(group.classes,['disputed','documented','recollection']);
  const side=disputesView(w,'reader','item#blade-7');assert.equal(side.label,'Oathkeeper');assert.equal(side.documented.length+side.recollection.length+side.disputed.length,3);
  // records are consulted, never studied for knowledge, and never raise field levels
  const before=knowledgeOf(w,'sage','history');const s=knowledgeAction(w,'sage',{action:'study',copy:r.copies[0]});assert.equal(s.gain,0);assert.equal(knowledgeOf(w,'sage','history'),before);
  w.knowledge.dirty=true;w.day++;knowledgeTick(w,secret);assert.ok(!(w.knowledge.institutionLevels['grand-library']?.history>0),'records add no field level');
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'commentary',source:r.copies[0]},secret),/Archival records/);
  // daily limit
  for(let i=0;i<30;i++)try{depositRecord(w,{key:'bulk-'+i,kind:'event',subject:{type:'event',id:String(i),name:'Fair '+i},verified:true,source:'record'});}catch(e){assert.match(e.message,/no more records today/);}
  assert.ok(Object.keys(w.knowledge.recordKeys).length<=LIMITS.list+20);
  assert.deepEqual(libraryIntegrity(w),[]);
});

test('the Grand Library seat is a real library establishment; only its visitors see rooms; reading changes no clock',()=>{
  const w=mini();
  assert.equal(grandLibrarySeat(w),'lib1','nearest the kingdom\'s heart');
  libraryTick(w,secret);assert.equal(libraryState(w).seat,'lib1');
  const day=w.day,v=libraryPlaceView(w,'reader','lib1');
  assert.equal(v.grand,true);assert.equal(v.name,LIB);assert.equal(v.present,true);assert.deepEqual(Object.keys(v.rooms),['reading','scriptorium','archive','scholars']);
  assert.ok(v.rooms.scholars.scholars.some(s=>s.id==='scribe1'));assert.ok(!v.rooms.scholars.scholars.some(s=>s.id==='rowan'));
  assert.equal(libraryPlaceView(w,'reader','lib2').grand,false);
  assert.throws(()=>libraryPlaceView(w,'reader','c1'),/Unknown library/);
  assert.equal(w.day,day,'viewing never advances time');
  assert.equal(atSeat(w,'far'),false);assert.equal(atSeat(w,'sage'),true);
  w.exploration.locations.reader='lib2';assert.throws(()=>libraryAction(w,'reader',{action:'commission',copy:'cp-1',destination:'self'}),/inside the Grand Library/);
});

test('commissioning a copy: real materials and a real wage; the copy arrives after the scribe\'s days; gold is conserved',()=>{
  const w=mini();const m=write(w,'sage',{form:'treatise',field:'history'});const shelf=m.copies[0];
  const total=gold(w),region=w.regions.r1.treasury,readerGold=w.actors.reader.gold,day=w.day;
  const r=libraryAction(w,'reader',{action:'commission',copy:shelf,destination:'self'});
  assert.equal(w.day,day);assert.equal(r.cost,COSTS.copy+FEES.scribeWage);assert.equal(w.actors.reader.gold,readerGold-r.cost);
  assert.equal(w.regions.r1.treasury,region+COSTS.copy,'materials paid to the regional treasury');assert.equal(gold(w),total,'conserved');
  assert.equal(w.actors.reader.turnBudget.used,1,'uses one of the day\'s activity turns');
  settle(w,()=>w.knowledge.projects[r.project].status!=='active');
  const c=w.knowledge.copies[m.copies.at(-1)];assert.equal(c.holder,'actor:reader');assert.equal(c.scribe,r.scribe.id);
  assert.throws(()=>libraryAction(w,'child',{action:'commission',copy:shelf,destination:'self'}),/Only adults/);
  w.actors.reader.gold=1;assert.throws(()=>libraryAction(w,'reader',{action:'commission',copy:shelf,destination:'self'}),/Requires 5 gold/);
  assert.throws(()=>libraryAction(w,'reader',{action:'commission',copy:shelf,destination:'elsewhere'}),/Choose your own/);
});

test('tutoring under a resident scholar pays the scholar and teaches; adults only; one per field per day',()=>{
  const w=mini();const total=gold(w),before=knowledgeOf(w,'reader','history'),s1=w.actors.scribe1.gold;
  const r=libraryAction(w,'reader',{action:'tutor',scholar:'scribe1',field:'history'});
  assert.ok(r.gain>0&&r.gain<=4);assert.ok(knowledgeOf(w,'reader','history')>before);assert.equal(w.actors.scribe1.gold,s1+FEES.tutor);assert.equal(gold(w),total);
  assert.throws(()=>libraryAction(w,'reader',{action:'tutor',scholar:'scribe1',field:'history'}),/Already taught/);
  assert.throws(()=>libraryAction(w,'child',{action:'tutor',scholar:'scribe1',field:'history'}),/adults/);
  assert.throws(()=>libraryAction(w,'reader',{action:'tutor',scholar:'lout',field:'history'}),/not in residence/);
  assert.throws(()=>libraryAction(w,'reader',{action:'command',target:'rowan'}),/Unknown library action/);
});

test('institutional learning: resident scholars study and teach over simulated days; stipends only from the library treasury',()=>{
  const w=mini();for(let k=0;k<3;k++)write(w,'sage',{form:'treatise',field:'history'});
  const start=Object.fromEntries(residentScholars(w).map(id=>[id,knowledgeOf(w,id,'history')])),total=gold(w);
  for(let d=0;d<60;d++){w.day++;knowledgeTick(w,secret);libraryTick(w,secret);}
  assert.ok(residentScholars(w).some(id=>knowledgeOf(w,id,'history')>start[id]),'scholars learned');
  assert.ok(knowledgeOf(w,'novice','history')>start.novice,'the novice was taught or studied');
  assert.ok(w.institutions.records['grand-library'].treasury>=LIMITS.treasuryReserve,'never below the reserve');
  assert.ok(libraryState(w).ledger.some(e=>e.kind==='stipend'));
  assert.equal(gold(w),total,'stipends move gold, never create it');
  assert.deepEqual(libraryPlaceIntegrity(w),[]);assert.deepEqual(libraryIntegrity(w),[]);
});

test('Rowan acts on Rowan\'s own motives: preserves endangered works, writes, summons; players cannot direct Rowan',()=>{
  const w=mini();const m=write(w,'sage',{form:'treatise',field:'law'});
  const mot=rowanMotives(w);assert.ok(mot.preserve>0,'a single shelved copy is endangered');
  const rg=w.actors.rowan.gold;
  while(w.day%7!==3)w.day++;libraryTick(w,secret); // the keeper's weekly decision
  const ch=libraryState(w).rowan.choices.at(-1);assert.equal(ch.choice,'preserve');assert.ok(w.actors.rowan.gold<rg,'Rowan pays from Rowan\'s purse');
  assert.ok(Object.values(w.knowledge.projects).some(p=>p.kind==='copy'&&p.sourceManuscript===m.id&&p.commission==='actor:rowan'));
  assert.ok(w.rowanHouse.chronicle.some(e=>e.event==='commissioned a copy'));
  // a player holding a work the library lacks is summoned; answers and presents; lends it to be copied; it returns
  const own=write(w,'reader',{form:'memoir',venue:undefined,deposit:false});w.knowledge.library.lastSummons={};
  for(let d=0;d<60&&!mySummons(w,'reader').length;d++){w.day++;knowledgeTick(w,secret);libraryTick(w,secret);}
  const [sm]=mySummons(w,'reader');assert.ok(sm,'the Keeper\'s Summons was issued');assert.equal(sm.reason,'rare-work');
  assert.ok(w.notices.some(n=>n.actor==='reader'&&n.kind==='keeper-summons'));
  libraryAction(w,'reader',{action:'answer',summons:sm.id,answer:'accept'});
  w.institutions.records['grand-library'].treasury=100;const rg2=w.actors.reader.gold;
  const out=libraryAction(w,'reader',{action:'present',summons:sm.id,lend:true});
  assert.equal(out.status,'honoured');assert.equal(out.stipend,FEES.summonsStipend);assert.equal(w.actors.reader.gold,rg2+FEES.summonsStipend);
  assert.ok(out.readerUntil>w.day);
  assert.equal(out.lent,true,'a free scribe copies the lent work');{settle(w,()=>own.copies.length>1,40);for(let d=0;d<25;d++){w.day++;libraryTick(w,secret);}
    assert.ok(own.copies.some(c=>w.knowledge.copies[c].holder==='grand-library'),'the library gained a copy');
    assert.equal(w.knowledge.copies[own.copies[0]].holder,'actor:reader','the lent original came home');}
  assert.equal(w.knowledge.manuscripts[own.id].reliability,'recollection');
  assert.throws(()=>libraryAction(w,'sage',{action:'present',summons:sm.id}),/not found/);
  assert.deepEqual(libraryPlaceIntegrity(w),[]);
});

test('knowledge influence is modest, capped and never stacks',()=>{
  assert.deepEqual(INFLUENCE_FIELDS,JSON.parse(JSON.stringify(PROFESSION_FIELDS)));
  const w=mini();migrateKnowledge(w);
  w.knowledge.learning.sage={fields:{law:100,languages:100,'military-science':100,history:100},read:{},reputation:0,authored:[]};
  w.knowledge.regionLevels.r1={agriculture:100,law:100};
  assert.equal(professionXpRate(w,'sage','scholar'),INFLUENCE_CAPS.profession);
  assert.equal(agricultureYieldMultiplier(w,'r1'),1+INFLUENCE_CAPS.agriculture);
  assert.equal(governanceUnrestRelief(w,'sage','r1'),INFLUENCE_CAPS.governance);
  assert.equal(diplomacyBonus(w,'sage'),INFLUENCE_CAPS.diplomacy);
  assert.ok(commandMoraleBonus(w,'sage')<=INFLUENCE_CAPS.military);
  // absurd inputs do not exceed the caps; nothing learned means nothing gained
  w.knowledge.learning.sage.fields.law=1e9;w.knowledge.regionLevels.r1.agriculture=1e9;
  assert.equal(governanceUnrestRelief(w,'sage','r1'),INFLUENCE_CAPS.governance);assert.equal(agricultureYieldMultiplier(w,'r1'),1.04);
  assert.equal(professionXpRate(w,'lout','soldier'),0);assert.equal(diplomacyBonus(w,'lout'),0);assert.equal(agricultureYieldMultiplier(w,'r2'),1);
  // professional work: the bonus is carried, at most +10% over many days
  const v={...mini(),missions:{}};migrateKnowledge(v);v.knowledge.learning.sage={fields:{history:100},read:{},reputation:0,authored:[]};
  v.regions.r1.treasury=10000;let base=0;
  for(let d=0;d<40;d++){v.day++;const before=v.actors.sage.professions.scholar.xp;careerAction(v,'sage',{action:'work',profession:'scholar'});base+=v.actors.sage.professions.scholar.lastOutcome.quality==='failure'?1:v.actors.sage.professions.scholar.lastOutcome.quality==='exceptional'?4:2;assert.ok(v.actors.sage.professions.scholar.xp>=before);}
  const gained=v.actors.sage.professions.scholar.xp-120;assert.ok(gained>=base&&gained<=Math.ceil(base*1.1),`${gained} vs ${base}`);
});

test('integration: a seeded world ticks with the library for 40 days; integrity holds; the clock only moves by ticks',()=>{
  const w=seedWorld(600);
  for(let d=0;d<40;d++)tick(w,secret);
  assert.equal(w.institutions.records['grand-library'].name,LIB);assert.equal(w.actors.rowan.enduringOath,'preserve-grand-library');
  assert.deepEqual(libraryIntegrity(w),[]);assert.deepEqual(libraryPlaceIntegrity(w),[]);
  const seat=grandLibrarySeat(w);if(seat){const v=libraryPlaceView(w,'rowan',seat);assert.equal(v.grand,true);}
  const day=w.day;for(const id of Object.keys(w.actors).slice(0,20))try{libraryAction(w,id,{action:'answer',summons:'none',answer:'accept'});}catch{}
  assert.equal(w.day,day);
  assert.ok(Object.values(w.knowledge.manuscripts).every(m=>RELIABILITY[m.reliability]));
  assert.ok(FORMS.memoir&&FORMS.account);
});

test('HTTP: /library needs a session, serves the library client, refuses unknown places and actions', {timeout: 120000}, async () => {
  const {startServer} = await import('./support/isolated-server.mjs');
  const srv = await startServer();
  try {
    assert.equal((await srv.call('/library?place=x')).status, 401);
    assert.equal((await fetch(srv.base + '/library-ui.js')).status, 200);
    const t = await srv.join('Library Reader', 'region-0');
    assert.equal((await srv.call('/library?place=nowhere', {token: t})).status, 400);
    const subj = await srv.call('/library?view=subjects', {token: t});assert.equal(subj.status, 200);assert.ok(Array.isArray(subj.data.subjects));
    const ex = (await srv.call('/exploration', {token: t})).data;
    const lib = ex.places.find(p => p.type === 'library');
    if (lib) { const v = await srv.call('/library?place=' + lib.id, {token: t}); assert.equal(v.status, 200); assert.equal(typeof v.data.grand, 'boolean'); }
    const bad = await srv.call('/library', {token: t, body: {action: 'command', target: 'rowan'}});assert.equal(bad.status, 400);assert.match(bad.data.error, /Unknown library action/);
    const k = await srv.call('/knowledge', {token: t});assert.equal(k.status, 200);assert.ok(Array.isArray(k.data.summons));assert.ok(!('record' in k.data.vocabulary.forms));assert.ok(k.data.vocabulary.forms.memoir);
    const st = await srv.call('/state', {token: t});const day = st.data.day;
    await srv.call('/library?view=subjects', {token: t});assert.equal((await srv.call('/state', {token: t})).data.day, day, 'reading never moves the clock');
  } finally { await srv.stop(); }
});

test('the Keeper staffs and funds the library: admits applicants, offers posts that NPCs accept or refuse, endows from Rowan\'s purse',()=>{
  const w=mini(),i=w.institutions.records['grand-library'];i.members={rowan:{joined:1}};i.treasury=0;
  Object.assign(w.actors,{keen:{id:'keen',name:'Keen',kind:'npc',alive:true,age:30,regionId:'r1',gold:200,ambition:'knowledge',professions:{merchant:{active:true,xp:0,level:0}},trust:{}},
    rich:{id:'rich',name:'Rich',kind:'npc',alive:true,age:30,regionId:'r1',gold:500,professions:{merchant:{active:true,xp:0,level:0}},trust:{}},
    appl:{id:'appl',name:'Applicant',kind:'npc',alive:true,age:30,regionId:'r1',gold:500,professions:{physician:{active:true,xp:10,level:0}},trust:{}}});
  for(const id of ['scribe1','scribe2','novice','sage','reader','monk','lout'])w.actors[id].regionId='r2';
  i.applications={appl:{day:1}};
  const total=gold(w);
  while(w.day%7!==3)w.day++;libraryTick(w,secret);
  assert.ok(i.members.appl,'a written application is admitted');
  const ch=libraryState(w).rowan.choices.at(-1);assert.equal(ch.choice,'recruit');
  assert.ok(i.members.keen,'a lover of learning accepts a post');assert.equal(w.actors.keen.professions.scholar?.active,true);
  assert.ok(!i.members.rich,'a comfortable merchant is not pressed into service');
  for(let k=0;k<3;k++){w.day+=7;libraryTick(w,secret);}
  assert.ok(libraryState(w).rowan.choices.some(c=>c.choice==='endow'));assert.ok(i.treasury>0);assert.equal(gold(w),total,'endowment moves Rowan\'s gold, never creates it');
  assert.ok(!libraryState(w).ledger.some(e=>e.kind==='admitted'&&e.actor==='rich'));
});
