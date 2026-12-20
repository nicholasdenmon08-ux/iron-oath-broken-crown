import {WIDTH,HEIGHT,createBattle,reachable,attackTargets,rallyOptions,validateOrders,resolveTurn,aiOrders,report} from './engine.mjs';
const $=id=>document.getElementById(id), stage=$('stage'), fallback=$('fallback');
const trainingCommander={id:'training-captain',name:'Sir Edric (training character)',heroicDeeds:10,heroicRank:'heroic',leadership:80,mounted:true,look:{heraldry:{colours:{field:'#2b4f8c',other:'#d4a93a'},charge:'lion'},body:{height:1.05},dress:{cloth:'#2b4f8c'}},gear:[{id:'training-axe',name:'The Crossing Axe (sample heirloom)',type:'bearded_axe',rarity:'rare',heirloom:true,look:{part:'axe'},weapon:true}]};
const fresh=()=>createBattle({seed:'Ashford Crossing',battleId:'training',sides:[
 [{id:'a',name:'Royal Foot',type:'infantry',count:80},{id:'b',name:'Bowmen',type:'archers',count:55},{id:'c',name:'Lancers',type:'cavalry',count:40,commander:trainingCommander},{id:'d',name:'Spears',type:'spearmen',count:65}],
 [{id:'x',name:'Rebel Spears',type:'spearmen',count:90},{id:'y',name:'Rebel Bowmen',type:'archers',count:55},{id:'z',name:'Rebel Riders',type:'cavalry',count:35},{id:'v',name:'Rebel Foot',type:'levy',count:50}]]});
let s=fresh(),selected='a',mode='move',orders=new Map(),renderScene=null,chargeDestination=null;
const colors={plain:0x68734c,hill:0x8b8a61,woods:0x364b37,rough:0x776c54,river:0x365e70,ford:0x92917b};
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const live=u=>u.count&&!u.routed&&!u.withdrawn;
function setOrder(o){try{validateOrders(s,0,[o]);orders.set(o.unit,o);$('hint').textContent='Order recorded: '+o.kind;draw()}catch(e){$('hint').textContent=e.message;}}
function cell(x,y){if(s.status!=='active')return;const u=s.units.find(v=>v.count&&!v.withdrawn&&v.x===x&&v.y===y);
 if(mode==='rally'&&u?.side===0&&u.routed){setOrder({unit:selected,kind:'rally',target:u.id});return;}
 if(mode==='charge'&&u?.side===1&&chargeDestination){setOrder({unit:selected,kind:'charge',...chargeDestination,target:u.id});chargeDestination=null;return;}
 if(mode==='charge'&&!u){if(reachable(s,selected).some(p=>p.x===x&&p.y===y)){chargeDestination={x,y};$('hint').textContent='Now select an adjacent enemy.';draw()}return;}
 if(u?.side===0&&live(u)){selected=u.id;chargeDestination=null;draw();return;}
 if(!selected)return;if(mode==='attack'&&u?.side===1)setOrder({unit:selected,kind:'attack',target:u.id});else if(mode==='move')setOrder({unit:selected,kind:'move',x,y});else $('hint').textContent='Choose a valid target.';}
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;return b}
function draw(){
 $('turn').textContent='Turn '+s.turn;$('status').textContent=s.status==='active'?'Orders awaiting command':s.winner===null?'Stalemate':s.winner===0?'Victory':'Defeat';
 const sel=s.units.find(u=>u.id===selected);const c=sel?.commander;const card=$('commander');card.replaceChildren();if(c){const title=document.createElement('strong');title.textContent=c.name+' · '+c.heroicRank;card.append(title);const rank=document.createElement('small');rank.textContent='Leadership '+c.leadership+' · Command radius 3 · '+(sel.rallyUsed?'Rally spent':'Rally available');card.append(rank);for(const item of c.gear){const gear=document.createElement('small');gear.textContent=item.name+' · '+item.rarity+(item.heirloom?' · heirloom':'');card.append(gear);}}
 $('units').replaceChildren();for(const u of s.units.filter(v=>v.side===0)){const b=button((u.commander?'⚑ ':'')+u.name+' · '+u.count+' · morale '+u.morale+' · fatigue '+u.fatigue+(u.ammo?' · ammunition '+u.ammo:'')+(orders.has(u.id)?' ✓':''),()=>{selected=u.id;draw()});b.disabled=!live(u)||s.status!=='active';b.classList.toggle('selected',u.id===selected);$('units').append(b)}
 $('cmds').replaceChildren();for(const k of ['move','attack','charge','brace','rest','hold','rally','withdraw']){const b=button(k[0].toUpperCase()+k.slice(1),()=>{mode=k;chargeDestination=null;if(['move','attack','charge','rally'].includes(k)){$('hint').textContent=k==='move'?'Select a reachable position.':k==='charge'?'Select a reachable destination next to the enemy, then the enemy.':k==='rally'?'Select a nearby broken friendly formation.':'Select an enemy within range.';draw()}else setOrder({unit:selected,kind:k})});b.disabled=!selected||s.status!=='active'||k==='rally'&&!rallyOptions(s,selected).length||k==='charge'&&!['cavalry','lightCavalry'].includes(sel?.type);b.classList.toggle('selected',mode===k);$('cmds').append(b)}
 const targets=new Set(mode==='attack'?attackTargets(s,selected):mode==='rally'?rallyOptions(s,selected):[]);const reach=new Set(['move','charge'].includes(mode)?reachable(s,selected).map(p=>p.y*WIDTH+p.x):[]);
 fallback.replaceChildren();for(let i=0;i<WIDTH*HEIGHT;i++){let x=i%WIDTH,y=Math.floor(i/WIDTH),u=s.units.find(v=>v.count&&!v.withdrawn&&v.x===x&&v.y===y);const b=button(u?(u.commander?'⚑':'')+u.name[0]+u.count:'',()=>cell(x,y));b.style.background=u?(u.side?'#8d3e36':'#365d8c'):hex(colors[s.terrain[i]]);if(reach.has(i)||targets.has(u?.id))b.style.outline='2px solid #e9c975';if(u?.routed)b.style.opacity='.55';b.setAttribute('aria-label',u?u.name+' '+u.count:s.terrain[i]+' '+(x+1)+','+(y+1));fallback.append(b)}
 $('summary').textContent=report(s).map((r,i)=>(i?'Rebel host':'Royal host')+': '+r.survivors+' remaining · '+r.losses+' lost').join('  |  ');
 $('log').textContent=s.log.slice(-6).reverse().map(r=>'Turn '+r.turn+' — '+(r.events.join(' · ')||'No engagement')).join('\n');$('log').style.whiteSpace='pre-line';$('end').disabled=s.status!=='active';renderScene?.(reach,targets);
}
$('end').onclick=()=>{try{s=resolveTurn(s,s.turn,[...orders.values()],aiOrders(s,1));orders.clear();if(!s.units.find(u=>u.id===selected&&live(u)))selected=s.units.find(u=>u.side===0&&live(u))?.id;$('hint').textContent='Orders resolved. Choose your next action.';draw()}catch(e){$('hint').textContent=e.message}};
$('reset').onclick=()=>{s=fresh();orders.clear();chargeDestination=null;selected='a';mode='move';draw()};draw();
// Reuse the game's existing Phaser boot layer; DOM board remains playable if vendor is unavailable.
try{
 const {createGame,loadPhaser}=await import('../game-engine.js'), P=await loadPhaser();
 const target=document.createElement('div');target.style.cssText='position:absolute;inset:0';stage.append(target);
 class Battlefield extends P.Scene{
  constructor(){super('battlefield')}
  create(){
   const g=this.add.graphics();
   renderScene=(reach=new Set(),targets=new Set())=>{
    g.clear();const w=this.scale.width/WIDTH,h=this.scale.height/HEIGHT;
    for(let i=0;i<s.terrain.length;i++){const x=i%WIDTH*w,y=Math.floor(i/WIDTH)*h,c=colors[s.terrain[i]];g.fillStyle(c).fillRect(x,y,w+1,h+1);g.fillStyle(0xffffff,.035).fillRect(x,y,w*.7,h*.5);
     if(s.terrain[i]==='woods'){for(let n=0;n<4;n++){const px=x+w*(.2+.2*n),py=y+h*(.25+.14*((i+n)%3));g.fillStyle(0x253b2c,.85).fillCircle(px,py,w*.13);}}
     if(reach.has(i))g.lineStyle(1,0xf4d68b,.8).strokeRect(x+1,y+1,w-2,h-2);
    }
    for(const u of s.units.filter(v=>v.count&&!v.withdrawn)){const x=(u.x+.5)*w,y=(u.y+.5)*h,c=u.side?0xb65d4c:0x547eaa;
      g.fillStyle(0x101612,.45).fillEllipse(x,y+h*.21,w*.8,h*.45);
      const n=Math.min(15,Math.max(1,Math.ceil(u.count/7)));for(let j=0;j<n;j++){const px=x-w*.33+(j%5)*w*.15,py=y-h*.25+Math.floor(j/5)*h*.21;g.fillStyle(c).fillEllipse(px,py,w*.12,h*.26);g.fillStyle(0xd9d6ca).fillCircle(px,py-h*.09,w*.05);}
      g.lineStyle(2,0xf0d08a).lineBetween(x+w*.31,y+h*.19,x+w*.31,y-h*.43);g.fillStyle(c).fillTriangle(x+w*.31,y-h*.43,x+w*.53,y-h*.32,x+w*.31,y-h*.21);
      if(u.commander){
       const hc=u.commander.look?.heraldry?.colours,field=hc?.field&&/^#[0-9a-f]{6}$/i.test(hc.field)?parseInt(hc.field.slice(1),16):c;
       g.lineStyle(1,0xe8d39a,.35).strokeCircle(x,y,Math.min(w,h)*1.4);
       g.fillStyle(0x131a16,.9).fillCircle(x,y,Math.min(w,h)*.23);
       g.fillStyle(field).fillCircle(x,y,Math.min(w,h)*.18);
       g.fillStyle(0xf6df9b).fillTriangle(x-w*.14,y-h*.27,x+w*.14,y-h*.27,x,y-h*.08);
       if(u.commander.gear.some(q=>q.heirloom||['rare','epic','legendary'].includes(q.rarity)))g.lineStyle(2,0xf4d27c).strokeCircle(x,y,Math.min(w,h)*.31);
      }
      if(targets.has(u.id))g.lineStyle(2,0xf2d194).strokeCircle(x,y,Math.min(w,h)*.44);
      if(u.id===selected)g.lineStyle(2,0xf2d194).strokeRect(x-w*.49,y-h*.48,w*.98,h*.96);
      g.fillStyle(0x171c18).fillRect(x-w*.35,y+h*.37,w*.7,3);g.fillStyle(0xe4cd76).fillRect(x-w*.35,y+h*.37,w*.7*u.morale/100,3);
    }
   };
   this.input.on('pointerup',p=>cell(Math.floor(p.x/(this.scale.width/WIDTH)),Math.floor(p.y/(this.scale.height/HEIGHT))));this.scale.on('resize',()=>draw());draw();
  }
 }
 await createGame(target,[Battlefield]);fallback.style.visibility='hidden';fallback.setAttribute('aria-hidden','true');fallback.inert=true;
}catch(e){renderScene=null;stage.querySelector(':scope > div:not(#fallback)')?.remove();console.warn('Phaser unavailable; accessible board active',e)}
