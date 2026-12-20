import test from 'node:test';import assert from 'node:assert/strict';
import {seedWorld,tick} from '../world.js';
import {institutionTick,institutionView} from '../institutions.js';
import {migrateKnowledge,knowledgeAction,knowledgeTick,knowledgeView,libraryView,manuscriptView,redactChronicle,teachKnowledge,knowledgeOf,libraryIntegrity,COSTS} from '../knowledge.js';
const secret='test-secret-123456789';
const LIB="The Grand Library of Nicholi De'mon";
function mini(){
  const actor=(id,o)=>({id,name:id.toUpperCase(),kind:'npc',alive:true,age:40,regionId:'r1',gold:100,food:100,professions:{},...o});
  return {day:10,regions:{r1:{id:'r1',name:'Ashford',culture:'Ashford',treasury:100},r2:{id:'r2',name:'Westmark',culture:'Westmark',treasury:100}},
    geography:{places:{abbey:{id:'abbey',name:'Saint Aldric',type:'religious',region:'r1'},vil:{id:'vil',name:'Millbrook',type:'village',region:'r1'}}},
    institutions:{records:{'grand-library':{id:'grand-library',canonicalLibrary:true,name:LIB,type:'academy',region:'r1',keeper:'rowan',leader:null,members:{},applications:{},apprentices:{},treasury:0,property:{library:{built:1}},history:[],politics:{alumni:{},patrons:{}}}}},
    actors:{rowan:{id:'rowan',name:'Sir Rowan Peregrine',kind:'authority',alive:true,regionId:'r1',gold:5000,enduringOath:'preserve-grand-library'},
      sage:actor('sage',{kind:'player',accountId:'a1',shareLifeNews:true,professions:{scholar:{active:true,xp:120,level:1}}}),
      monk:actor('monk',{kind:'player',accountId:'a2',professions:{clergy:{active:true,xp:40,level:0}}}),
      reader:actor('reader',{kind:'player',professions:{merchant:{active:true,xp:0,level:0}}}),
      lout:actor('lout',{professions:{soldier:{active:true,xp:0,level:0}}}),
      child:actor('child',{kind:'player',age:12}),
      far:actor('far',{kind:'player',accountId:'a3',regionId:'r2',professions:{scholar:{active:true,xp:120,level:1}}})}};
}
function author(w,id='sage',b={}){knowledgeAction(w,id,{action:'research',form:'treatise',field:'history',venue:'grand-library',deposit:true,...b},secret);let n=0;while(!w.knowledge.projects[`proj-${w.knowledge.projectSerial}`].result&&n++<200){w.day++;knowledgeTick(w,secret);}return w.knowledge.manuscripts[`ms-${w.knowledge.serial}`];}

test('migration is additive and idempotent on a seeded world and on older partial knowledge state',()=>{
  const w=seedWorld(600);institutionTick(w);
  const before=JSON.stringify({...w,knowledge:undefined});
  migrateKnowledge(w);const once=JSON.stringify(w.knowledge);migrateKnowledge(w);
  assert.equal(JSON.stringify(w.knowledge),once);
  assert.equal(JSON.stringify({...w,knowledge:undefined}),before,'no other world state touched');
  const old={knowledge:{manuscripts:{'ms-1':{id:'ms-1',title:'Old',field:'law',quality:40,copies:['cp-1']}},copies:{'cp-1':{id:'cp-1',manuscript:'ms-1',holder:'actor:x'}}},day:5};
  migrateKnowledge(old);migrateKnowledge(old);
  assert.equal(old.knowledge.manuscripts['ms-1'].title,'Old');assert.equal(old.knowledge.manuscripts['ms-1'].access,'public');assert.deepEqual(old.knowledge.manuscripts['ms-1'].copies,['cp-1']);assert.equal(old.knowledge.copies['cp-1'].condition,100);
  const rt=JSON.parse(JSON.stringify(w));migrateKnowledge(rt);assert.equal(JSON.stringify(rt.knowledge),once,'survives save/load');
  // canon preserved
  assert.equal(w.institutions.records['grand-library'].name,LIB);assert.equal(w.actors.rowan.enduringOath,'preserve-grand-library');
});

test('authorship lifecycle: research, work, completion, deposit in the Grand Library, reputation and costs',()=>{
  const w=mini(),gold=w.actors.sage.gold,treasury=w.regions.r1.treasury;
  const r=knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history',venue:'grand-library',deposit:true},secret);
  assert.equal(r.project.form,'treatise');assert.equal(w.actors.sage.gold,gold-COSTS.research);assert.equal(w.regions.r1.treasury,treasury+COSTS.research);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'primer',field:'history'}),/Already engaged/);
  knowledgeAction(w,'sage',{action:'work'},secret);assert.throws(()=>knowledgeAction(w,'sage',{action:'work'}),/already worked/);
  for(let i=0;i<40&&!w.knowledge.manuscripts['ms-1'];i++){w.day++;knowledgeTick(w,secret);}
  const m=w.knowledge.manuscripts['ms-1'];assert.ok(m,'manuscript written');
  assert.equal(m.title,'The Ashford Treatise on History');assert.deepEqual(m.authors,['sage']);assert.equal(m.language,'Ashford');assert.ok(m.quality>=1&&m.quality<=100);
  assert.equal(w.knowledge.copies[m.copies[0]].holder,'grand-library');assert.equal(w.knowledge.library.acquisitions[0].via,'deposit');assert.equal(w.knowledge.library.acquisitions[0].keeper,'rowan');
  assert.ok(knowledgeView(w,'sage').reputation>0);assert.equal(knowledgeView(w,'sage').authored[0].id,'ms-1');
  assert.ok(w.knowledge.regionLevels.r1.history>0);assert.ok(w.knowledge.institutionLevels['grand-library'].history>0);
  const second=author(w);assert.equal(second.title,'The Ashford Treatise on History II');
});

test('copying creates a real copy with provenance; study transfers knowledge with library bonus; teaching hook',()=>{
  const w=mini(),m=author(w),lib=m.copies[0];
  const start=knowledgeOf(w,'reader','history');
  const s=knowledgeAction(w,'reader',{action:'study',copy:lib});assert.ok(s.gain>0);assert.ok(knowledgeOf(w,'reader','history')>start);
  assert.throws(()=>knowledgeAction(w,'reader',{action:'study',copy:lib}),/already studied/);
  knowledgeAction(w,'monk',{action:'copy',copy:lib,destination:'self'});
  for(let i=0;i<30&&m.copies.length<2;i++){w.day++;knowledgeTick(w,secret);}
  assert.equal(m.copies.length,2);const c=w.knowledge.copies[m.copies[1]];assert.equal(c.holder,'actor:monk');assert.ok(c.fidelity<=100&&c.fidelity>=40);
  assert.ok(m.provenance.some(e=>e.event==='copied'&&e.scribe==='monk'));
  // the monk donates the copy to the scriptorium at the abbey
  knowledgeAction(w,'monk',{action:'donate',copy:c.id,to:'place:abbey'});assert.equal(c.holder,'place:abbey');
  assert.equal(libraryView(w,'reader','place:abbey').holdings.length,1);
  // mentorship hook
  const before=knowledgeOf(w,'lout','history'),t=teachKnowledge(w,'sage','lout','history');assert.ok(t.gain>0&&knowledgeOf(w,'lout','history')>before);
  assert.throws(()=>teachKnowledge(w,'sage','lout','history'),/Already taught/);
  assert.throws(()=>teachKnowledge(w,'sage','far','history'),/together/);
  assert.throws(()=>teachKnowledge(w,'child','lout','history'),/adults/);
});

test('decay, inheritance, loss of all copies and library recovery',()=>{
  const w=mini(),m=author(w,'sage',{deposit:false});const c=w.knowledge.copies[m.copies[0]];assert.equal(c.holder,'actor:sage');
  w.actors.sage.spouse='monk';w.actors.sage.alive=false;w.day+=30;knowledgeTick(w,secret);
  assert.equal(c.holder,'actor:monk','copy inherited by spouse');
  c.condition=.5;w.day+=30;knowledgeTick(w,secret);
  assert.ok(c.destroyed);assert.equal(m.status,'lost');assert.ok(w.knowledge.events.some(e=>e.type==='manuscript-lost'&&e.manuscript===m.id));
  assert.throws(()=>knowledgeAction(w,'monk',{action:'study',copy:c.id}),/not found/);
  // library destruction damages holdings; recovery revives a real destroyed copy
  const w2=mini(),m2=author(w2);const lc=w2.knowledge.copies[m2.copies[0]];lc.condition=50;
  w2.institutions.records['grand-library'].archiveLost=true;w2.day++;knowledgeTick(w2,secret);
  assert.ok(lc.destroyed);assert.equal(m2.status,'lost');
  w2.institutions.records['grand-library'].recoveredManuscripts=1;w2.day++;knowledgeTick(w2,secret);
  assert.ok(!lc.destroyed);assert.equal(lc.condition,20);assert.equal(m2.status,'extant');
  assert.deepEqual(libraryIntegrity(w2),[]);
});

test('every Grand Library holding is a real manuscript in a seeded 120-day run; canon and institution view intact',()=>{
  const w=seedWorld(600);institutionTick(w);
  for(let d=0;d<120;d++){w.day++;knowledgeTick(w,secret);}
  const s=w.knowledge;assert.ok(Object.keys(s.manuscripts).length>0,'NPC scholars authored works');
  assert.deepEqual(libraryIntegrity(w),[]);
  const v=libraryView(w,'rowan');
  for(const h of v.holdings){const c=s.copies[h.id];assert.ok(c&&!c.destroyed&&c.holder==='grand-library');assert.ok(s.manuscripts[c.manuscript]);assert.equal(h.manuscript.id,c.manuscript);}
  for(const a of s.library.acquisitions)assert.ok(s.copies[a.copy]&&s.manuscripts[a.manuscript]);
  assert.equal(v.name,LIB);assert.equal(v.keeper.id,'rowan');assert.equal(v.keeper.oath,'preserve-grand-library');assert.equal(v.founder,"Nicholi De'mon");
  assert.ok(institutionView(w,'rowan').some(i=>i.canonicalLibrary&&i.name===LIB));
});

test('chronicles redact concealed characters, hidden heirs, minors, private players, private unions, military and economics',()=>{
  const w=mini();
  Object.assign(w.actors,{hid:{id:'hid',name:'Hidden Heir',kind:'npc',alive:true,age:20,regionId:'r1'},con:{id:'con',name:'Masked',kind:'npc',alive:true,age:30,regionId:'r1',concealed:true},kid:{id:'kid',name:'Kid',kind:'npc',alive:true,age:3,regionId:'r1',parentIds:['sage']},pub:{id:'pub',name:'Public',kind:'player',alive:true,age:30,regionId:'r1',shareLifeNews:true}});
  w.protectedHeirs={x:{heir:'hid',parent:'sage',guardian:'monk',status:'protected'}};
  const raw=[{day:1,type:'death',actor:'lout'},{day:1,type:'death',actor:'hid'},{day:1,type:'birth',actor:'kid',related:['sage']},{day:2,type:'marriage',actor:'sage',related:['con']},{day:2,type:'marriage',actor:'sage',related:['pub']},{day:2,type:'marriage',actor:'monk',related:['lout']},{day:2,type:'marriage',actor:'reader',related:['lout']},{day:3,type:'coming-of-age',actor:'lout',related:['hid','sage']},{day:3,type:'army-march',region:'r1',actor:'lout'},{day:4,type:'food-shortage',region:'r1',treasury:999,gold:5},{day:4,type:'courtship',actor:'sage',related:['monk']},{day:5,type:'death',actor:'con'},{day:5,type:'death',actor:'child'}];
  const out=redactChronicle(w,raw),text=JSON.stringify(out);
  for(const bad of ['MONK','hid','Hidden Heir','con','Masked','kid','Kid','READER','army-march','courtship','999','treasury','CHILD'])assert.ok(!text.includes(`"${bad}"`)&&!text.includes(bad==='999'?'999':`"${bad}"`),bad);
  assert.deepEqual(out.map(e=>e.type),['death','marriage','coming-of-age','food-shortage']);
  assert.deepEqual(out[2].related.map(r=>r.id),['sage'],'hidden heir dropped from related parents');
  assert.deepEqual(Object.keys(out[3]).sort(),['day','region','type']);
  // a chronicle manuscript compiles only public events and is re-redacted at view time
  w.chronicles={events:raw.filter(e=>e.actor&&e.type!=='army-march').map((e,i)=>({id:i+1,...e,related:e.related??[]}))};w.integration={serial:1,events:[],ledger:[],places:{},lastDay:-1,archive:[{id:1,day:4,type:'food-shortage',region:'r1',amount:50}]};
  w.day=6;const m=author(w,'sage',{form:'chronicle',field:undefined,venue:undefined,deposit:false});
  assert.equal(m.form,'chronicle');assert.match(m.title,/^Chronicle of Ashford, Days \d+ to \d+$/);
  assert.ok(m.entries.some(e=>e.actor==='lout'));assert.ok(!JSON.stringify(m.entries).includes('"con"'));assert.ok(!JSON.stringify(m.entries).includes('amount'));
  w.actors.lout.concealed=true;assert.ok(!manuscriptView(w,'reader',m.id).entries.some(e=>e.actor==='lout'),'view-time redaction');
});

test('server-side authorization refusals have clear messages',()=>{
  const w=mini();
  assert.throws(()=>knowledgeAction(w,'child',{action:'research',form:'primer',field:'history'}),/Only adults/);
  assert.throws(()=>knowledgeAction(w,'lout',{action:'research',form:'primer',field:'history'}),/literacy/);
  assert.throws(()=>knowledgeAction(w,'far',{action:'research',form:'treatise',field:'history',venue:'grand-library'}),/present at/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'alchemy'}),/Unknown field/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'sonnet',field:'history'}),/Unknown manuscript form/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'compendium',field:'history'}),/compendium requires/);
  w.actors.sage.gold=1;assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history'}),/Requires 2 gold/);w.actors.sage.gold=100;
  w.exploration={journeys:{sage:{due:99}},locations:{}};assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history'}),/travelling/);delete w.exploration;
  w.warLedger={captives:{sage:{}}};assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history'}),/Captives/);delete w.warLedger;
  // scriptorium presence follows the recorded settlement location
  w.exploration={journeys:{},locations:{sage:'vil'}};assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history',venue:'place:abbey'}),/present at Scriptorium of Saint Aldric/);delete w.exploration;
  assert.throws(()=>knowledgeAction(w,'sage',{action:'fly'}),/Unknown scholarly action/);
  const m=author(w,'sage',{access:'restricted'});const c=m.copies[0];
  assert.throws(()=>knowledgeAction(w,'lout',{action:'copy',copy:c}),/trained scribe/);
  assert.throws(()=>knowledgeAction(w,'reader',{action:'study',copy:c}),/restricted/);
  assert.throws(()=>knowledgeAction(w,'child',{action:'study',copy:c}),/young readers/);
  assert.throws(()=>knowledgeAction(w,'reader',{action:'setAccess',manuscript:m.id,level:'public'}),/lead author/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'setAccess',manuscript:m.id,level:'secret'}),/shelved work/);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'grant',manuscript:m.id,other:'child'}),/another adult/);
  knowledgeAction(w,'sage',{action:'grant',manuscript:m.id,other:'reader'});assert.ok(knowledgeAction(w,'reader',{action:'study',copy:c}).field==='history');
  // a secret work is invisible to others and can never be shelved
  w.day++;const sec=author(w,'sage',{access:'secret',deposit:false,venue:undefined});
  assert.throws(()=>manuscriptView(w,'reader',sec.id),/Manuscript not found/);
  assert.ok(manuscriptView(w,'sage',sec.id).readable);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'donate',copy:sec.copies[0],to:'grand-library'}),/never shelved/);
  assert.ok(!libraryView(w,'reader').holdings.some(h=>h.manuscript.id===sec.id));
  // anonymous authorship hides authors from other viewers and from provenance
  w.day++;const anon=author(w,'sage',{anonymous:true});
  assert.deepEqual(manuscriptView(w,'reader',anon.id).authors,[]);assert.ok(!manuscriptView(w,'reader',anon.id).provenance.some(e=>e.actor));
  // a young reader may study a public primer even without letters, and gains some literacy
  w.day++;const primer=author(w,'sage',{form:'primer'});const kidLetters=knowledgeOf(w,'child','letters');
  assert.ok(knowledgeAction(w,'child',{action:'study',copy:primer.copies[0]}).gain>0);assert.ok(knowledgeOf(w,'child','letters')>kidLetters);
});

test('deterministic NPC scholarship for identical seeds',()=>{
  const run=()=>{const w=seedWorld(600);institutionTick(w);for(let d=0;d<90;d++){w.day++;knowledgeTick(w,secret);}return JSON.stringify(w.knowledge);};
  assert.equal(run(),run());
});

test('knowledge tick is cheap at 10,000 NPCs (365 days)',()=>{
  const w=seedWorld(10000);institutionTick(w);
  const t=performance.now();for(let d=0;d<365;d++){w.day++;knowledgeTick(w,secret);}const ms=performance.now()-t;
  assert.ok(ms<365*25,`average ${(ms/365).toFixed(2)}ms per day`);
  const n=Object.keys(w.knowledge.manuscripts).length;assert.ok(n>0&&n<200,`realistic low authorship rate (${n})`);
  assert.deepEqual(libraryIntegrity(w),[]);
});

test('integration: world tick followed by knowledgeTick on a live-shaped world',()=>{
  const w=seedWorld(600);
  for(let i=0;i<2;i++){tick(w,secret);knowledgeTick(w,secret);}
  assert.equal(w.knowledge.lastDay,w.day);assert.ok(knowledgeView(w,Object.keys(w.actors).find(k=>w.actors[k].kind==='npc')).vocabulary.forms.treatise);
});

test('derived works: co-authorship, commentary, translation and restoration keep lineage',()=>{
  const w=mini();
  w.actors.far.regionId='r1';w.knowledge=undefined;
  knowledgeAction(w,'sage',{action:'research',form:'treatise',field:'history',open:true});
  assert.throws(()=>knowledgeAction(w,'child',{action:'join',project:'proj-1'}),/Only adults/);
  knowledgeAction(w,'far',{action:'join',project:'proj-1'});
  for(let i=0;i<40&&!w.knowledge.manuscripts['ms-1'];i++){w.day++;knowledgeTick(w,secret);}
  const base=w.knowledge.manuscripts['ms-1'];assert.deepEqual(base.authors,['sage','far']);
  knowledgeAction(w,'sage',{action:'donate',copy:base.copies[0],to:'grand-library'});assert.equal(w.knowledge.library.acquisitions.at(-1).via,'donation');
  w.day++;const com=author(w,'far',{form:'commentary',field:undefined,venue:undefined,deposit:false,source:base.copies[0]});
  assert.equal(com.title,'Commentary upon The Ashford Treatise on History');assert.deepEqual(com.derivedFrom,[base.id]);
  assert.throws(()=>knowledgeAction(w,'sage',{action:'research',form:'translation',source:base.copies[0],language:'Klingon'}),/canonical language/);
  w.knowledge.learning.sage.fields.languages=40;
  w.day++;const tr=author(w,'sage',{form:'translation',field:undefined,venue:undefined,deposit:false,source:base.copies[0],language:'Westmark'});
  assert.equal(tr.language,'Westmark');assert.ok(tr.quality<=base.quality);assert.match(tr.title,/rendered in the Westmark tongue$/);
  assert.deepEqual(manuscriptView(w,'reader',base.id).derivatives.sort(),[com.id,tr.id].sort());
  const c=w.knowledge.copies[base.copies[0]];c.condition=40;w.day++;knowledgeAction(w,'monk',{action:'restore',copy:c.id});assert.equal(c.condition,60);
});
