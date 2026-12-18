// Each artwork belongs to one persistent geography ID, never a display name.
const seasons=new Set(['spring','summer','autumn','winter']);
export function resolveLocationArt(place,season,catalog={}){
 if(!place?.id)return null;
 const entry=Object.hasOwn(catalog,place.id)?catalog[place.id]:null;
 if(!entry||entry.locationId!==place.id)return null;
 const valid=a=>a?.approved===true&&typeof a.file==='string'&&/^[a-zA-Z0-9_/-]+\.png$/.test(a.file)&&!a.file.includes('..');
 const variant=seasons.has(season)?entry.seasons?.[season]:null;
 const chosen=valid(variant)&&variant.referenceSha256===entry.master?.sha256?variant:valid(entry.master)?entry.master:null;
 return chosen?{locationId:place.id,file:chosen.file,season:chosen===variant?season:null}:null;
}
