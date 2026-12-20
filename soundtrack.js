import {readFileSync} from 'node:fs';
export const originalCatalog=Object.freeze(JSON.parse(readFileSync(new URL('./soundtrack-catalog.json',import.meta.url),'utf8')).map(t=>{const g=t.group;const house=Object.keys({delmont:1,elswyth:1,lyanne:1,mccray:1,stevenson:1,humphreys:1,halvar:1,peregrine:1}).find(h=>g.startsWith(h+'-')||g.startsWith('house-'+h+'-'));const mood=g.includes('cradle-of-tomorrow')?'birth':g.includes('weight-of-a-name')?'coming-of-age':g.includes('two-houses')?'marriage':g.includes('hearth-grows-cold')?'death':g.includes('kingdoms-collide')?'war':house?'anthem':'peace';return {...t,house,mood};}));
export function selectRecording(pool,{previous,preferred,random=Math.random}={}){if(!pool.length)return null;const chosen=pool.find(t=>t.id===preferred);if(chosen)return chosen;const eligible=pool.length>1?pool.filter(t=>t.id!==previous):pool;return eligible[Math.min(eligible.length-1,Math.max(0,Math.floor(random()*eligible.length)))];}
export const tracks=Object.freeze([{id:'gold-leaf',title:'Gold Leaf and Cedar',mood:'peace'},{id:'yamamah',title:'Iron Oath March — Yamamah Echo',mood:'war'},{id:'cruel-fate',title:'O Cruel Fate — Arabic',mood:'mourning'}]);
export function trackFor(mood){return tracks.find(t=>t.mood===mood)??tracks[0];}
export function trackFile(path,available=[]){return [...tracks,...registeredArrangements(available)].find(t=>path===`/soundtrack/${t.id}.mp3`)?.id;}

 // Planned assets are not playable until explicitly registered as available.
export const houseThemes=Object.freeze({delmont:'iron-oath',elswyth:'where-my-heart-remains',lyanne:'unbroken-flame',mccray:'highland-oath',stevenson:'blood-of-the-ancestors',humphreys:'dragon-of-the-valley',halvar:'sons-of-the-north',peregrine:'beyond-the-horizon'});
export const arrangements=Object.freeze(['anthem','peace','war','love','mourning','glory']);
export function adaptiveTrack({house,mood='peace',available=[],previous,preferred,random}={}){
 const theme=Object.hasOwn(houseThemes,house)?houseThemes[house]:undefined;
 const arrangement=arrangements.includes(mood)?mood:'peace';
 const ready=new Set(available);
 if(theme){const id=theme+'-'+arrangement;if(ready.has(id))return {id,mood:arrangement,house};}
 // A house's recordings are its anthem, heard in peace as well; war and mourning use the shared recordings.
 const moods=arrangement==='mourning'?['mourning','death']:[arrangement];
 const own=theme&&(arrangement==='anthem'||arrangement==='peace')?originalCatalog.filter(t=>ready.has(t.id)&&t.house===house):[];
 const shared=originalCatalog.filter(t=>ready.has(t.id)&&!t.house&&moods.includes(t.mood));
 return selectRecording(own.length?own:shared,{previous,preferred,random})??trackFor(arrangement);
}

export function registeredArrangements(available=[]){
 const ready=new Set(available);
 return [...originalCatalog,...ceremonialTracks,...Object.entries(houseThemes).flatMap(([house,theme])=>arrangements.map(mood=>({id:theme+'-'+mood,title:theme.replaceAll('-',' ')+' — '+mood,house,mood})))].filter(t=>ready.has(t.id));
}

export const ceremonialTracks=Object.freeze([{id:'the-cradle-of-tomorrow',title:'The Cradle of Tomorrow',mood:'birth'},{id:'two-houses-one-hearth',title:'Two Houses, One Hearth',mood:'marriage'},{id:'when-the-hearth-grows-cold',title:'When the Hearth Grows Cold',mood:'death'},{id:'the-weight-of-a-name',title:'The Weight of a Name',mood:'coming-of-age'}]);
export function ceremonyTrack(event,available=[],options={}){return selectRecording([...originalCatalog,...ceremonialTracks].filter(t=>t.mood===event&&available.includes(t.id)),options);}

// Which house theme a character hears (2026-12-20 soundtrack audit). Resolved from stable character ids and
// lineage, not display names: canon spellings differ ("Ser Aldric McCray", formerly "Mcray"; "Halvar Skold", "Nat Stevenson the
// Third"), so surname matching misassigned themes. Elswyth and Lyanne have personal themes; the rest of the
// Delmont family hears the Delmont theme.
const PERSONAL_THEME = Object.freeze({'delmont-eliza': 'elswyth', 'delmont-sloane': 'lyanne'});
const ROOT_IDS = Object.freeze({delmont: 'delmont', halvar: 'halvar', mccray: 'mccray', rowan: 'peregrine', 'nat-stevenson': 'stevenson', humphreys: 'humphreys'});
const NAME_ALIASES = Object.freeze({delmont: 'delmont', mccray: 'mccray', mcray: 'mccray', halvar: 'halvar', halvarsson: 'halvar', skold: 'halvar', stevenson: 'stevenson', humphreys: 'humphreys', peregrine: 'peregrine'});
export function musicHouseFor(w, actorId) {
  const a = w?.actors?.[actorId]; if (!a) return null;
  if (PERSONAL_THEME[a.id]) return PERSONAL_THEME[a.id];
  const byId = id => ROOT_IDS[id] ?? (/-mccray$/.test(id) ? 'mccray' : /^halvar-/.test(id) ? 'halvar' : /-stevenson$/.test(id) ? 'stevenson' : /^delmont-/.test(id) ? 'delmont' : null);
  const byName = p => { for (const t of String(p.house ?? p.dynasty ?? '').concat(' ', p.name ?? '').toLowerCase().split(/[^a-z]+/)) if (NAME_ALIASES[t]) return NAME_ALIASES[t]; return null; };
  for (let p = a, hops = 0; p && hops < 6; hops++, p = w.actors[p.parentIds?.[0]]) { const h = byId(p.id) ?? byName(p); if (h) return h; }
  return null;
}
