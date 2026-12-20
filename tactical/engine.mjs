// Independent deterministic field-battle prototype. No world mutation or network authority.
export const WIDTH=18, HEIGHT=12, MAX_TURNS=32;
const types={levy:{speed:2,power:1,range:1,armor:1},infantry:{speed:2,power:1.2,range:1,armor:1.25},spearmen:{speed:2,power:1.1,range:1,armor:1.15},archers:{speed:2,power:.8,range:5,armor:.75},cavalry:{speed:4,power:1.6,range:1,armor:1.1},lightCavalry:{speed:5,power:1.3,range:1,armor:.9},crossbow:{speed:2,power:1.15,range:4,armor:.85},guard:{speed:2,power:1.4,range:1,armor:1.4},engineer:{speed:2,power:.65,range:1,armor:.85}};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const key=(x,y)=>y*WIDTH+x;
const valid=(x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<WIDTH&&y>=0&&y<HEIGHT;
const active=u=>u.count>0&&!u.routed&&!u.withdrawn;
const mounted=u=>['cavalry','lightCavalry'].includes(u.type);
const ranged=u=>['archers','crossbow'].includes(u.type);
const check=(c,m)=>{if(!c)throw Error(m)};
function hash(s){let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0)/4294967296}
export function terrain(seed='Ashford'){
 return Array.from({length:WIDTH*HEIGHT},(_,i)=>{const x=i%WIDTH,y=Math.floor(i/WIDTH);
 const river=9+Math.round(Math.sin(y*.7));
 if(x===river)return [3,8].includes(y)?'ford':'river';
 const n=hash(seed+':'+x+':'+y);
 return x>2&&x<7&&y<5&&n>.33?'hill':x>10&&y>6&&n>.25?'woods':n>.85?'rough':'plain';});
}
export function createBattle({seed='Ashford',sides,weather='clear',battleId=null}){
 check(Array.isArray(sides)&&sides.length===2,'two sides required');
 const units=[];const ids=new Set();
 for(let side=0;side<2;side++){
  const groups=sides[side];check(Array.isArray(groups)&&groups.length>0&&groups.length<=12,'1–12 formations per side');check(groups.filter(g=>g.commander).length<=1,'one commander per side');
  groups.forEach((g,i)=>{
   check(typeof g.id==='string'&&g.id.length>0&&!ids.has(g.id)&&Object.hasOwn(types,g.type)&&Number.isSafeInteger(g.count)&&g.count>0&&g.count<=100000,'invalid formation');
   ids.add(g.id);const x=side?WIDTH-2-Math.floor(i/6):1+Math.floor(i/6),y=1+(i%6)*2;
   units.push({id:g.id,name:String(g.name??g.type),side,type:g.type,x,y,count:g.count,initial:g.count,morale:clamp(Number.isFinite(g.morale)?g.morale:75,0,100),fatigue:0,experience:clamp(Number.isFinite(g.experience)?g.experience:0,0,100),routed:false,withdrawn:false,stance:'hold',sourceType:g.sourceType??g.type,facing:side?[-1,0]:[1,0],ammo:ranged(g)?8:0,commander:g.commander?structuredClone(g.commander):null,rallyUsed:false});
  });
 }
 return {version:2,battleId,seed:String(seed),weather:['clear','rain','snow','fog'].includes(weather)?weather:'clear',terrain:terrain(seed),turn:1,status:'active',winner:null,units,log:[]};
}
export function reachable(s,id){
 const u=s.units.find(x=>x.id===id);if(!u||!active(u))return [];
 const budget=Math.max(1,types[u.type].speed-(u.fatigue>=70?1:0)-(s.weather==='snow'?1:0));
 const occupied=new Set(s.units.filter(v=>v.count>0&&!v.withdrawn&&v.id!==id).map(v=>key(v.x,v.y)));
 const found=new Map([[key(u.x,u.y),0]]),queue=[[u.x,u.y,0]];
 while(queue.length){const [x,y,c]=queue.shift();for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(!valid(nx,ny))continue;const k=key(nx,ny),t=s.terrain[k];if(t==='river'||occupied.has(k))continue;const next=c+(['hill','woods','rough','ford'].includes(t)?2:1)+(s.weather==='rain'&&['rough','ford'].includes(t)?1:0);if(next<=budget&&next<(found.get(k)??Infinity)){found.set(k,next);queue.push([nx,ny,next]);}}}
 return [...found].filter(([k])=>k!==key(u.x,u.y)).map(([k,cost])=>({x:k%WIDTH,y:Math.floor(k/WIDTH),cost}));
}
function range(s,u){return ranged(u)&&['rain','fog'].includes(s.weather)?3:types[u.type].range;}
function face(u,t){const dx=t.x-u.x,dy=t.y-u.y;return Math.abs(dx)>=Math.abs(dy)?[Math.sign(dx),0]:[0,Math.sign(dy)];}
function visible(s,u,t){
 if(!ranged(u))return true;
 const steps=Math.max(Math.abs(u.x-t.x),Math.abs(u.y-t.y));
 for(let n=1;n<steps;n++){const x=Math.round(u.x+(t.x-u.x)*n/steps),y=Math.round(u.y+(t.y-u.y)*n/steps);if(s.terrain[key(x,y)]==='woods')return false;}
 return true;
}
function canAttack(s,u,t){return dist(u,t)<= (ranged(u)&&u.ammo===0?1:range(s,u))&&visible(s,u,t);}
export function attackTargets(s,id){const u=s.units.find(v=>v.id===id);return !u||!active(u)?[]:s.units.filter(t=>active(t)&&t.side!==u.side&&canAttack(s,u,t)).map(t=>t.id);}
function rallyTargets(s,u){return s.units.filter(t=>t.side===u.side&&t.id!==u.id&&t.count>0&&!t.withdrawn&&t.routed&&dist(u,t)<=3&&t.count>t.initial*.2);}
export function rallyOptions(s,id){const u=s.units.find(v=>v.id===id);return u&&active(u)&&u.commander&&!u.rallyUsed?rallyTargets(s,u).map(t=>t.id):[];}
function commanderAura(s,u){const c=s.units.find(v=>v.side===u.side&&v.commander&&active(v)&&dist(v,u)<=3);return c?1+Math.min(.14,(c.commander.leadership??50)*.001+Math.min(8,c.commander.heroicDeeds??0)*.005):1;}

export function validateOrders(s,side,orders){
 check(s.status==='active'&&[0,1].includes(side)&&Array.isArray(orders)&&orders.length<=12,'invalid turn');
 const seen=new Set();
 for(const o of orders){
  check(o&&typeof o==='object'&&!seen.has(o.unit),'duplicate or invalid order');seen.add(o.unit);
  const u=s.units.find(v=>v.id===o.unit);check(u&&u.side===side&&active(u),'formation unavailable');
  check(['hold','move','attack','brace','rest','withdraw','rally','reform','charge'].includes(o.kind),'unknown order');
  if(o.kind==='charge'){const t=s.units.find(v=>v.id===o.target);check(mounted(u)&&u.fatigue<70&&t&&t.side!==u.side&&active(t)&&dist(u,t)>=2&&dist(o,t)===1&&reachable(s,u.id).some(p=>p.x===o.x&&p.y===o.y)&&['plain','hill'].includes(s.terrain[key(o.x,o.y)]),'charge unavailable');}
  if(o.kind==='move')check(reachable(s,u.id).some(p=>p.x===o.x&&p.y===o.y),'destination unreachable');
  if(o.kind==='attack'){const t=s.units.find(v=>v.id===o.target);check(t&&active(t)&&t.side!==u.side&&canAttack(s,u,t),'target out of range or obscured');}
  if(o.kind==='brace')check(!ranged(u)&&!mounted(u),'formation cannot brace');
  if(o.kind==='rally')check(rallyOptions(s,u.id).includes(o.target),'rally unavailable');
  if(o.kind==='reform')check(Array.isArray(o.facing)&&[[1,0],[-1,0],[0,1],[0,-1]].some(f=>f[0]===o.facing[0]&&f[1]===o.facing[1]),'invalid facing');
  if(o.kind==='withdraw')check(u.side===0?u.x<=1:u.x>=WIDTH-2,'withdraw at own edge');
 }
 return true;
}
export function resolveTurn(state,turn,ordersA,ordersB){
 check(turn===state.turn,'stale turn');validateOrders(state,0,ordersA);validateOrders(state,1,ordersB);
 const s=structuredClone(state), orders=new Map([...ordersA,...ordersB].map(o=>[o.unit,o])), events=[],actions=[];
 const moves=new Map();for(const u of s.units.filter(active)){const o=orders.get(u.id)??{kind:'hold'};u.stance=o.kind;
 if(o.kind==='move'||o.kind==='charge'){const k=key(o.x,o.y);moves.set(k,[...(moves.get(k)??[]),u]);}
 else if(o.kind==='withdraw'){u.withdrawn=true;events.push(u.name+' withdrew');}
 else if(o.kind==='reform'){u.facing=[...o.facing];u.fatigue=Math.max(0,u.fatigue-5);}
 else if(o.kind==='rally'){const t=s.units.find(v=>v.id===o.target);if(!t.routed)continue;t.routed=false;t.morale=Math.max(t.morale,30+Math.min(15,u.commander.heroicDeeds??0));u.rallyUsed=true;events.push(u.commander.name+' rallied '+t.name);actions.push({kind:'participation',commander:u.commander.id,formation:u.id},{kind:'heroic-rally',commander:u.commander.id,target:t.id});}
 else if(o.kind==='rest'){u.fatigue=Math.max(0,u.fatigue-18);u.morale=Math.min(100,u.morale+3);}
 else if(o.kind==='hold'||o.kind==='brace')u.fatigue=Math.max(0,u.fatigue-5);
 }
 const moved=new Set();for(const [k,us] of moves){if(us.length!==1){events.push('Contested ground: formations held');continue;}const u=us[0];const destination={x:k%WIDTH,y:Math.floor(k/WIDTH)};u.facing=face(u,destination);u.x=destination.x;u.y=destination.y;u.fatigue=clamp(u.fatigue+8,0,100);moved.add(u.id);}
 const damage=new Map(), combatFacing=new Map(s.units.map(u=>[u.id,[...u.facing]]));
 for(const u of s.units.filter(active)){const o=orders.get(u.id);if(o?.kind!=='attack'&&!(o?.kind==='charge'&&moved.has(u.id)))continue;const t=s.units.find(v=>v.id===o.target);if(!active(t)||!canAttack(s,u,t)){events.push(u.name+' lost its target');continue;}
 const direction=face(t,u),front=direction[0]*combatFacing.get(t.id)[0]+direction[1]*combatFacing.get(t.id)[1],flank=front<0?1.35:front===0?1.15:1;
 u.facing=face(u,t);if(ranged(u)&&u.ammo>0)u.ammo--;
 if(u.commander)actions.push({kind:'participation',commander:u.commander.id,formation:u.id});
 if(t.commander)actions.push({kind:'participation',commander:t.commander.id,formation:t.id});
 const ground=s.terrain[key(t.x,t.y)],cover=ground==='woods'&&ranged(u)?.55:ground==='hill'?.85:1;
 const counter=mounted(u)&&t.type==='spearmen'&&t.stance==='brace'&&front>0?.42:1;
 const guard=t.stance==='brace'&&front>0?.65:1, fatigue=1-u.fatigue/150,morale=.5+u.morale/150;
 const charge=o.kind==='charge'?(t.type==='spearmen'&&t.stance==='brace'&&front>0?.65:1.35):1;
 const loss=Math.max(1,Math.round(u.count*.19*types[u.type].power/types[t.type].armor*cover*counter*guard*fatigue*morale*flank*charge*commanderAura(s,u)*(1+u.experience/200)*(.85+.3*hash(s.seed+':'+turn+':'+u.id+':'+t.id))));
 damage.set(t.id,(damage.get(t.id)??0)+loss);u.fatigue=clamp(u.fatigue+12,0,100);
 events.push(u.name+' engaged '+t.name);
 }
 const newRouts=[];for(const u of s.units){const n=Math.min(u.count,damage.get(u.id)??0);if(!n)continue;u.count-=n;u.morale=clamp(u.morale-Math.ceil(50*n/Math.max(1,u.count+n)),0,100);events.push(u.name+' lost '+n);if(u.count>0&&(u.morale<=22||u.count<=u.initial*.2)){u.routed=true;newRouts.push(u);events.push(u.name+' broke formation');}}
 for(const r of newRouts)for(const u of s.units.filter(v=>v.side===r.side&&active(v)&&dist(v,r)<=2))u.morale=Math.max(0,u.morale-(r.commander?12:5));
 const strength=[0,1].map(side=>s.units.filter(u=>u.side===side&&active(u)).reduce((n,u)=>n+u.count,0));
 if(strength.includes(0)||turn>=MAX_TURNS){s.status='resolved';s.winner=strength.includes(0)&&strength[0]!==strength[1]?(strength[0]>0?0:1):null;}
 s.log.push({turn,events,actions});s.turn++;return s;
}
export function aiOrders(s,side){
 const enemies=s.units.filter(u=>u.side!==side&&active(u)),used=new Set();
 return s.units.filter(u=>u.side===side&&active(u)).map(u=>{
 const t=[...enemies].sort((a,b)=>dist(u,a)-dist(u,b)||a.id.localeCompare(b.id))[0];
 if(!t)return {unit:u.id,kind:'hold'};
 const rally=rallyOptions(s,u.id)[0];if(rally)return {unit:u.id,kind:'rally',target:rally};
 if(canAttack(s,u,t))return {unit:u.id,kind:'attack',target:t.id};
 if(u.fatigue>=75)return {unit:u.id,kind:'rest'};
 const p=reachable(s,u.id).filter(p=>!used.has(key(p.x,p.y))).sort((a,b)=>dist(a,t)-dist(b,t)||a.cost-b.cost)[0];
 if(p&&dist(p,t)<dist(u,t)){used.add(key(p.x,p.y));return {unit:u.id,kind:'move',x:p.x,y:p.y};}
 return {unit:u.id,kind:'hold'};
 });
}
export function report(s){return [0,1].map(side=>({side,initial:s.units.filter(u=>u.side===side).reduce((n,u)=>n+u.initial,0),survivors:s.units.filter(u=>u.side===side).reduce((n,u)=>n+u.count,0),losses:s.units.filter(u=>u.side===side).reduce((n,u)=>n+u.initial-u.count,0)}));}
