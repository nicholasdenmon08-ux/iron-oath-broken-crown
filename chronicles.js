const state=w=>w.chronicles??={known:{},events:[],serial:0};
export function chronicleTick(w){const s=state(w);const record=(type,a,related=[])=>s.events.push({id:++s.serial,day:w.day,type,actor:a.id,name:a.name,related});
for(const a of Object.values(w.actors)){if(!['npc','player'].includes(a.kind))continue;const old=s.known[a.id];const now={alive:!!a.alive,spouse:a.spouse??null,age:a.age};
if(!old){if(s.initialized&&a.alive&&a.age>=0&&a.age<1)record('birth',a,[...(a.parentIds??[])]);}
else{if(old.alive&&!now.alive)record('death',a);if(old.alive&&now.alive&&Number.isFinite(old.age)&&old.age<18&&now.age>=18)record('coming-of-age',a,[...(a.parentIds??[])]);if(now.alive&&now.spouse&&old.spouse!==now.spouse&&a.id.localeCompare(now.spouse)<0&&w.actors[now.spouse]?.spouse===a.id)record('marriage',a,[now.spouse]);}
s.known[a.id]=now;}s.initialized=true;}
export function familyChronicle(w,id){const s=state(w),family=new Set([id]),queue=[id];while(queue.length){const a=w.actors[queue.pop()];for(const p of a?.parentIds??[]){if(!family.has(p)){family.add(p);queue.push(p);}}}return s.events.filter(e=>family.has(e.actor)||e.related.some(p=>family.has(p)));}
