// Physical geography v1. Coordinates remain compatible with the canonical 300 x 200 world.
export const ATLAS_VERSION=1;
export const ATLAS_BOUNDS=Object.freeze({width:300,height:200});
function hash(x,y){let n=Math.imul(x,374761393)+Math.imul(y,668265263)+19373;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise(x,y){const a=Math.floor(x),b=Math.floor(y);let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;}
export function elevation(x,y){const edge=Math.min(x-12+16*Math.sin(y/24),288-x+15*Math.sin(y/29+1),y-10+15*Math.sin(x/32),190-y+18*Math.sin(x/37+2), (1-Math.pow(Math.abs((x-150)/153),4)-Math.pow(Math.abs((y-100)/104),4))*45);const ridge=Math.exp(-Math.pow((y-65-23*Math.sin(x/47)-7*Math.sin(x/11))/12,2));const islands=[[12,95,7,13],[282,18,9,6],[175,188,13,5],[25,175,6,8],[8,45,4,7],[290,145,5,10]];const island=Math.max(...islands.map(([a,b,w,h])=>180*(1-Math.hypot((x-a)/w,(y-b)/h))));return Math.round(Math.max(0,island,Math.min(3400,edge*65-180+240*(noise(x/13,y/13)-.5),180+1800*ridge+850*noise(x/27,y/27)+420*noise(x/9,y/9)+180*noise(x/3,y/3))));}
export function terrainAt(x,y){const h=elevation(x,y);const moisture=noise(x/31+40,y/31+70);return h===0?'water':h<100?'coast':h>1900?'mountains':h>1200?'highlands':moisture>.62?'forest':moisture<.25?'drylands':'plains';}
export function buildTerrain(step=2){if(!Number.isInteger(step)||step<2||step>20)throw Error('invalid terrain resolution');const features=[];for(let y=0;y<200;y+=step)for(let x=0;x<300;x+=step){const X=Math.min(300,x+step),Y=Math.min(200,y+step),cx=(x+X)/2,cy=(y+Y)/2;const h=elevation(cx,cy);features.push({type:'Feature',properties:{elevation:h,terrain:terrainAt(cx,cy),moisture:noise(cx/31+40,cy/31+70),shade:Math.round((elevation(cx-1,cy-1)-elevation(cx+1,cy+1))/10)},geometry:{type:'Polygon',coordinates:[[[x,y],[X,y],[X,Y],[x,Y],[x,y]]]}});}return {type:'FeatureCollection',features};}

// Convert canonical game coordinates to a fictional geographic projection.
export function atlasCoordinate(x,y){return [(x-150)*.12,(100-y)*.12];}
export function atlasGeoJSON(collection){return {...collection,features:collection.features.map(f=>({...f,geometry:{...f.geometry,coordinates:f.geometry.type==='Polygon'?f.geometry.coordinates.map(r=>r.map(p=>atlasCoordinate(...p))):f.geometry.type==='LineString'?f.geometry.coordinates.map(p=>atlasCoordinate(...p)):atlasCoordinate(...f.geometry.coordinates)}}))};}
export function buildRivers(){const features=[];for(let x=20;x<290;x+=23){let p=[x,65+23*Math.sin(x/47)],points=[p],seen=new Set();for(let i=0;i<180;i++){const [a,b]=p;if(elevation(a,b)===0)break;const options=[];for(const dx of [-2,0,2])for(const dy of [-2,0,2])if(dx||dy){const q=[a+dx,b+dy];if(q[0]>=0&&q[0]<=300&&q[1]>=0&&q[1]<=200&&!seen.has(q.join(',')))options.push(q);}options.sort((q,r)=>elevation(...q)-elevation(...r));if(!options.length||elevation(...options[0])>=elevation(a,b))break;p=options[0];seen.add(p.join(','));points.push(p);}if(points.length>8)features.push({type:'Feature',properties:{kind:'river'},geometry:{type:'LineString',coordinates:points}});}return {type:'FeatureCollection',features};}
export function settlementFeatures(places){return {type:'FeatureCollection',features:places.map(p=>({type:'Feature',properties:{id:p.id,name:p.name,type:p.type,owner:p.owner??'',terrain:p.terrain},geometry:{type:'Point',coordinates:[p.x,p.y]}}))};}

export function terrainRaster(width=900,height=600){
 const pixels=new Uint8Array(width*height*3);
 const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 const clamp=v=>Math.max(0,Math.min(1,v));
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
 const x=(i+.5)*300/width,y=(j+.5)*200/height,h=elevation(x,y),m=noise(x/31+40,y/31+70);
 let c=h===0?mix([45,76,91],[105,146,145],clamp(.25*noise(x/12,y/12)+.75*Math.max(elevation(x-3,y),elevation(x+3,y),elevation(x,y-3),elevation(x,y+3))/250)):mix([190,159,104],[92,119,77],clamp((m-.2)/.6));
 if(h>0){c=mix(c,[210,190,145],1-clamp(h/140));c=mix(c,[143,132,113],clamp((h-900)/1000));c=mix(c,[232,228,211],clamp((h-1900)/1000));}
 const slope=h===0?0:Math.max(-38,Math.min(38,(elevation(x-.7,y-.7)-elevation(x+.7,y+.7))*.45));
 const grain=(hash(i,j)-.5)*5+(noise(x*2,y*2)-.5)*9;
 const treeX=Math.floor(x*2),treeY=Math.floor(y*2),tx=x*2-treeX-.5,ty=y*2-treeY-.5;const canopy=Math.hypot(tx,ty*1.25);if(h>140&&h<1350&&m>.59&&hash(treeX,treeY)>.35&&canopy<.38){c=mix([35,65,43],[101,132,70],clamp((.38-canopy)*2+(-tx-ty)*.6));}if(h>1400){const rock=noise(x*2.8,y*2.8),ridge=Math.abs(noise(x*1.2,y*1.2)-.5);c=mix(c,[78,74,66],clamp((rock-.48)*.65+ridge*.3));}if(h>120&&h<850&&m>.30&&m<.59){const fx=x+2*noise(x/5,y/5),fy=y+2*noise(x/5+9,y/5);const field=noise(x/3,y/3);if(field>.57){const furrow=Math.sin(fx*10+fy*3);c=mix(c,furrow>.65?[124,103,62]:[202,178,111],.28);}}if(h>1550){const crag=Math.abs(Math.sin(x*2.2+y*.9+noise(x/2,y/2)*5));c=mix(c,[65,62,58],clamp((crag-.72)*.8));}const k=(j*width+i)*3;for(let z=0;z<3;z++)pixels[k+z]=Math.max(0,Math.min(255,Math.round(c[z]+slope+grain)));
 }return pixels;
}

export function visualSettlement(x,y,id=''){let seed=0;for(const c of id)seed=Math.imul(seed,31)+c.charCodeAt(0)|0;const jx=(hash(seed,11)-.5)*5,jy=(hash(seed,23)-.5)*5;let a=Math.max(0,Math.min(300,x+jx)),b=Math.max(0,Math.min(200,y+jy));if(elevation(a,b)>100)return [a,b];let best=null,score=Infinity;for(let k=0;k<160;k++){const r=3+hash(seed,k+100)*32,t=hash(seed,k+400)*Math.PI*2,u=a+r*Math.cos(t),v=b+r*Math.sin(t);if(u<0||u>300||v<0||v>200||elevation(u,v)<150)continue;const cost=r+hash(seed,k+800)*18;if(cost<score){score=cost;best=[u,v];}}if(best)return best;return [x,y];}

export function routeTerrain(a,b){const points=[a];const n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/3));for(let i=1;i<n;i++){const t=i/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;let best=[x,y],cost=Infinity;for(let dx=-6;dx<=6;dx+=2)for(let dy=-6;dy<=6;dy+=2){const u=x+dx,v=y+dy;if(u<0||u>300||v<0||v>200)continue;const h=elevation(u,v),score=(h<35?10000:0)+h/180+Math.hypot(dx,dy)*1.5+Math.hypot(u-points.at(-1)[0],v-points.at(-1)[1])*.5;if(score<cost){cost=score;best=[u,v];}}points.push(best);}points.push(b);return points;}
