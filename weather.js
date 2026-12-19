const seasons=['spring','summer','autumn','winter'];
const effects=Object.freeze({
 clear:[100,100,100,100],rain:[115,85,90,85],drought:[45,100,95,90],
 storm:[75,55,45,60],fog:[95,80,85,40],snow:[40,50,60,65]
});
// One weather shape everywhere: {season, condition, harvest, travel, trade, visibility}. Older saves stored a
// bare condition string (civilizationTick used to overwrite the object daily, including 'dust' for arid
// regions); those are normalized on load and at the start of every tick, without resetting the world.
const ALIAS={dust:'drought'};
export const WEATHER_CONDITIONS=Object.freeze(Object.keys(effects));
export function weatherCondition(v){const raw=typeof v==='string'?v:v?.condition??v?.kind??v?.type;const c=ALIAS[raw]??raw;return Object.hasOwn(effects,c??'')?c:'clear';}
export function normalizeWeather(v,{day=0}={}){if(v&&typeof v==='object'&&Object.hasOwn(effects,v.condition)&&['harvest','travel','trade','visibility'].every(k=>Number.isFinite(v[k]))&&seasons.includes(v.season))return v;const condition=weatherCondition(v),[harvest,travel,trade,visibility]=effects[condition];const season=seasons.includes(v?.season)?v.season:seasons[Math.floor(Math.max(0,day)/90)%4];return {season,condition,harvest,travel,trade,visibility};}
export function normalizeWorldWeather(w){for(const r of Object.values(w?.regions??{}))r.weather=normalizeWeather(r.weather,{day:w.day??0});return w;}
function hash(s){let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0;}
export function regionalWeather({day=0,regionId='',climate='temperate',seed='iron-oath'}={}){
 if(!Number.isSafeInteger(day)||day<0)throw Error('invalid weather day');
 const season=seasons[Math.floor(day/90)%4];
 const pools=climate==='arid'?['clear','clear','drought','drought','storm']:season==='winter'?['snow','snow','clear','fog','storm']:season==='spring'?['rain','rain','clear','fog','storm']:season==='summer'?['clear','clear','drought','rain','storm']:['clear','rain','fog','storm'];
 const condition=pools[hash(JSON.stringify([seed,regionId,Math.floor(day/3),season]))%pools.length];
 const [harvest,travel,trade,visibility]=effects[condition];
 return {season,condition,harvest,travel,trade,visibility};
}

export function weatherRitual(w,id,b){
 const a=w.actors[id],r=w.regions[b.region],p=['witch','sorcerer'].map(k=>a?.professions?.[k]).filter(c=>c?.active).sort((x,y)=>y.xp-x.xp)[0];
 if(!a?.alive||a.age<18||a.provisionalAge||a.faith!=='mystic'||!p||p.xp<40||!r||a.regionId!==r.id||w.travel?.[id]||w.warLedger?.captives?.[id])throw Error('ritual unavailable');
 const s=w.weatherMagic??={effects:{},cooldowns:{},history:[]};
 if((s.cooldowns[id]??-1)>w.day||s.effects[r.id]?.until>=w.day||a.gold<30||a.food<5||!['rain','clear','drought','storm','fog','snow'].includes(b.condition))throw Error('ritual unavailable');
 if(['drought','storm','snow'].includes(b.condition)&&p.xp<80)throw Error('mastery insufficient');
 a.gold-=30;r.treasury+=30;a.food-=5;s.cooldowns[id]=w.day+28;
 const success=hash(JSON.stringify([w.day,id,r.id,b.condition,w.magicSeed??'iron-oath']))%100<Math.min(90,45+Math.floor(p.xp/4));
 if(success)s.effects[r.id]={condition:b.condition,from:w.day+1,until:w.day+Math.min(7,3+Math.floor(p.xp/40)),caster:id};
 s.history.push({day:w.day,region:r.id,caster:id,condition:b.condition,success});s.history=s.history.slice(-300);
 return {success};
}
export function applyWeatherMagic(w,r,day,weather){const e=w.weatherMagic?.effects?.[r.id];if(!e||day<e.from||day>e.until)return weather;const [harvest,travel,trade,visibility]=effects[e.condition];return {...weather,condition:e.condition,harvest,travel,trade,visibility};}
