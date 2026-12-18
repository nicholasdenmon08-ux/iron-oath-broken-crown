// Physical geography v1. Coordinates remain compatible with the canonical 300 x 200 world.
export const ATLAS_VERSION=1;
export const ATLAS_BOUNDS=Object.freeze({width:300,height:200});
function hash(x,y){let n=Math.imul(x,374761393)+Math.imul(y,668265263)+19373;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise(x,y){const a=Math.floor(x),b=Math.floor(y);let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;}
export function elevation(x,y){const edge=Math.min(x,300-x,y,200-y);const ridge=Math.exp(-Math.pow((y-65-23*Math.sin(x/47))/19,2));return Math.round(Math.max(0,Math.min(3400,edge*65-350,180+1800*ridge+850*noise(x/27,y/27)+420*noise(x/9,y/9))));}
export function terrainAt(x,y){const h=elevation(x,y);const moisture=noise(x/31+40,y/31+70);return h===0?'water':h<100?'coast':h>1900?'mountains':h>1200?'highlands':moisture>.62?'forest':moisture<.25?'drylands':'plains';}
export function buildTerrain(step=4){if(!Number.isInteger(step)||step<2||step>20)throw Error('invalid terrain resolution');const features=[];for(let y=0;y<200;y+=step)for(let x=0;x<300;x+=step){const X=Math.min(300,x+step),Y=Math.min(200,y+step),cx=(x+X)/2,cy=(y+Y)/2;const h=elevation(cx,cy);features.push({type:'Feature',properties:{elevation:h,terrain:terrainAt(cx,cy),shade:Math.round((elevation(cx-1,cy-1)-elevation(cx+1,cy+1))/10)},geometry:{type:'Polygon',coordinates:[[[x,y],[X,y],[X,Y],[x,Y],[x,y]]]}});}return {type:'FeatureCollection',features};}
