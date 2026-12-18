const seasons=['spring','summer','autumn','winter'];
const effects=Object.freeze({
 clear:[100,100,100,100],rain:[115,85,90,85],drought:[45,100,95,90],
 storm:[75,55,45,60],fog:[95,80,85,40],snow:[40,50,60,65]
});
function hash(s){let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0;}
export function regionalWeather({day=0,regionId='',climate='temperate',seed='iron-oath'}={}){
 if(!Number.isSafeInteger(day)||day<0)throw Error('invalid weather day');
 const season=seasons[Math.floor(day/90)%4];
 const pools=climate==='arid'?['clear','clear','drought','drought','storm']:season==='winter'?['snow','snow','clear','fog','storm']:season==='spring'?['rain','rain','clear','fog','storm']:season==='summer'?['clear','clear','drought','rain','storm']:['clear','rain','fog','storm'];
 const condition=pools[hash(JSON.stringify([seed,regionId,Math.floor(day/3),season]))%pools.length];
 const [harvest,travel,trade,visibility]=effects[condition];
 return {season,condition,harvest,travel,trade,visibility};
}
